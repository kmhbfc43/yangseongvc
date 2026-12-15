-- ════════════════════════════════════════════════════════════════════════════
-- 2026-12-15 운영 결정 반영
--  1. 민원인은 로그인 없이 쿠키(사건 조회 토큰)만으로 접수·조회·철회·계약 서명 가능.
--     카카오 등으로 로그인한 민원인은 기존처럼 계정으로 접수.
--     쿠키 사건을 로그인 계정에 연결하는 기능은 만들어 두고, 설정으로 켜고 끔 (기본: 끔).
--  2. 건축사사무소 등록 → 자동 승인 / 관리자 확인 후 승인, 설정으로 전환 (기본: 관리자 확인).
--  토큰 원문은 저장하지 않고 SHA-256 해시만 저장합니다.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 설정 ───────────────────────────────────────────────────────────────────
create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  description text not null default '',
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id)
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon;
revoke insert, update, delete on public.app_settings from authenticated;
create policy settings_admin_read on public.app_settings for select to authenticated using (private.is_admin());

insert into public.app_settings (key, value, description) values
  ('office_auto_approve', 'false', '건축사사무소 등록 즉시 자동 승인 (false = 관리자 확인 후 승인)'),
  ('office_auto_dispatch', 'true', '자동 승인 시 배차(대기열 열람·수임)도 바로 허용'),
  ('link_anonymous_cases_on_login', 'false', '로그인한 민원인이 쿠키로 접수한 사건을 자기 계정에 연결할 수 있게 함');

create function private.setting_bool(p_key text, p_default boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value #>> '{}')::boolean from public.app_settings where key = p_key), p_default)
$$;

create function public.admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin_only'; end if;
  update public.app_settings set value = p_value, updated_at = now(), updated_by = auth.uid() where key = p_key;
  if not found then raise exception 'setting_unknown'; end if;
  perform private.log(null, 'setting_changed', jsonb_build_object('key', p_key, 'value', p_value));
end $$;

-- ── 카카오 등 소셜 로그인: 이름 필드가 제공자마다 다름 ─────────────────────────
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name',
                           new.raw_user_meta_data ->> 'nickname', ''));
  return new;
end $$;

-- ── 사무소 승인: 설정에 따라 자동 승인 ──────────────────────────────────────
create or replace function private.guard_office() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_admin() or current_setting('app.bypass_guard', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'pending'; new.dispatch_enabled := false; new.created_by := auth.uid();
  elsif new.status is distinct from old.status or new.dispatch_enabled is distinct from old.dispatch_enabled then
    raise exception 'office_status_change_forbidden';
  end if;
  return new;
end $$;

create or replace function public.register_office(p_name text, p_rep text, p_license text, p_reg_no text,
                                                  p_address text, p_phone text, p_sigungu text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_auto boolean := private.setting_bool('office_auto_approve', false);
begin
  if auth.uid() is null then raise exception 'auth_required'; end if;
  insert into public.offices (name, representative_name, architect_license_no, office_reg_no, address, phone,
                              service_sigungu, status, dispatch_enabled, created_by)
  values (p_name, p_rep, p_license, p_reg_no, p_address, p_phone, coalesce(p_sigungu, '{}'), 'pending', false, auth.uid())
  returning id into v_id;
  insert into public.office_members (office_id, user_id, member_role) values (v_id, auth.uid(), 'owner');

  if v_auto then
    perform set_config('app.bypass_guard', 'on', true);
    update public.offices set status = 'approved',
           dispatch_enabled = private.setting_bool('office_auto_dispatch', true)
     where id = v_id;
    update public.profiles set role = 'architect' where id = auth.uid() and role = 'citizen';
    perform set_config('app.bypass_guard', 'off', true);
  end if;

  perform private.log(null, 'office_registered',
    jsonb_build_object('office_id', v_id, 'reg_no', p_reg_no, 'auto_approved', v_auto));
  return v_id;
end $$;

-- ── 쿠키(토큰) 민원인 ─────────────────────────────────────────────────────
alter table public.cases alter column applicant_id drop not null;
alter table public.cases add column access_token_hash bytea unique;
alter table public.cases add column submitted_anonymously boolean not null default false;
alter table public.cases add constraint cases_has_owner check (applicant_id is not null or access_token_hash is not null);

create function private.token_hash(p_token text) returns bytea
language sql immutable set search_path = '' as $$
  select sha256(convert_to(coalesce(p_token, ''), 'UTF8'))
$$;

-- 접수: 로그인 없이. 반환한 토큰은 서버가 httpOnly 쿠키에 보관
create function public.submit_case_anon(
  p_address text, p_sido text, p_sigungu text,
  p_building_type public.building_type, p_violation_summary text, p_est_violation_area numeric,
  p_completed_by_cutoff text, p_intake jsonb,
  p_owner_name text, p_owner_phone text,
  p_consent_privacy boolean, p_consent_third_party boolean
) returns table (case_id uuid, case_no text, access_token text)
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_no text; v_token text;
begin
  if not (p_consent_privacy and p_consent_third_party) then raise exception 'consent_required'; end if;
  if length(trim(coalesce(p_address, ''))) < 5 then raise exception 'address_required'; end if;
  if length(trim(coalesce(p_owner_name, ''))) = 0 or length(trim(coalesce(p_owner_phone, ''))) < 9 then
    raise exception 'contact_required'; end if;
  -- 전체 비로그인 접수 속도 제한 (API를 거치지 않은 직접 호출 대비)
  if (select count(*) from public.cases
       where submitted_anonymously and created_at > now() - interval '10 minutes') >= 50 then
    raise exception 'rate_limited';
  end if;

  v_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into public.cases (applicant_id, access_token_hash, submitted_anonymously, address, address_public, sido, sigungu,
                            building_type, violation_summary, est_violation_area, completed_by_cutoff, intake)
  values (auth.uid(), private.token_hash(v_token), auth.uid() is null, trim(p_address), private.mask_address(trim(p_address)),
          p_sido, p_sigungu, p_building_type, p_violation_summary, p_est_violation_area, p_completed_by_cutoff,
          coalesce(p_intake, '{}'))
  returning id, cases.case_no into v_id, v_no;

  insert into public.case_contacts (case_id, owner_name, owner_phone, consent_privacy_at, consent_third_party_at)
  values (v_id, trim(p_owner_name), trim(p_owner_phone), now(), now());

  perform private.log(v_id, 'case_submitted', jsonb_build_object('via', 'cookie_token'));
  return query select v_id, v_no, v_token;
end $$;

-- 조회: 쿠키의 토큰으로만. 개인정보·정확한 지번 정보는 돌려주지 않음(본인이 입력한 주소는 반환)
create function public.get_cases_by_tokens(p_tokens text[])
returns table (case_id uuid, case_no text, stage public.case_stage, address text, building_type public.building_type,
               violation_summary text, est_violation_area numeric, eligibility jsonb, estimate jsonb,
               office_name text, office_phone text, contract_fee bigint, contract_scope text,
               architect_signed boolean, citizen_signed boolean, filed_at date, locked boolean,
               created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(array_length(p_tokens, 1), 0) > 20 then raise exception 'too_many_tokens'; end if;
  return query
  select c.id, c.case_no, c.stage, c.address, c.building_type, c.violation_summary, c.est_violation_area,
         c.eligibility, c.estimate, o.name, o.phone, k.fee_krw, k.scope,
         k.architect_signed_at is not null, k.citizen_signed_at is not null, c.filed_at, c.locked,
         c.created_at, c.updated_at
  from public.cases c
  left join public.offices o on o.id = c.office_id
  left join public.contracts k on k.case_id = c.id
  where c.access_token_hash in (select private.token_hash(t) from unnest(coalesce(p_tokens, '{}')) t)
  order by c.created_at desc;
end $$;

create function public.withdraw_case_by_token(p_case uuid, p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.cases set stage = 'withdrawn'
   where id = p_case and access_token_hash = private.token_hash(p_token)
     and stage in ('submitted', 'claimed') and not locked;
  if not found then raise exception 'cannot_withdraw'; end if;
  delete from public.contracts where case_id = p_case and citizen_signed_at is null;
  perform private.log(p_case, 'stage_changed', jsonb_build_object('to', 'withdrawn', 'role', 'citizen', 'via', 'cookie_token'));
end $$;

create function public.sign_contract_by_token(p_case uuid, p_token text, p_fee_seen bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.cases; k public.contracts;
begin
  select * into v from public.cases where id = p_case and access_token_hash = private.token_hash(p_token);
  select * into k from public.contracts where case_id = p_case;
  if v.id is null or v.stage <> 'claimed' or v.locked or k.case_id is null or k.architect_signed_at is null then
    raise exception 'cannot_sign';
  end if;
  if k.fee_krw <> p_fee_seen then raise exception 'contract_changed'; end if;
  update public.contracts set citizen_signed_at = now(), citizen_signed_by = auth.uid() where case_id = p_case;
  update public.cases set stage = 'contracted' where id = p_case;
  perform private.log(p_case, 'contract_signed', jsonb_build_object('fee_krw', k.fee_krw, 'via', 'cookie_token'));
end $$;

-- 로그인한 민원인이 쿠키 사건을 자기 계정으로 가져오기 (설정 link_anonymous_cases_on_login)
create function public.link_cases_to_me(p_tokens text[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  if auth.uid() is null then raise exception 'auth_required'; end if;
  if not private.setting_bool('link_anonymous_cases_on_login', false) then raise exception 'linking_disabled'; end if;
  if coalesce(array_length(p_tokens, 1), 0) > 20 then raise exception 'too_many_tokens'; end if;
  with upd as (
    update public.cases set applicant_id = auth.uid()
     where applicant_id is null
       and access_token_hash in (select private.token_hash(t) from unnest(coalesce(p_tokens, '{}')) t)
    returning id
  )
  select count(*) into v_count from upd;
  perform private.log(null, 'cases_linked', jsonb_build_object('count', v_count));
  return v_count;
end $$;

-- 비로그인 화면이 설정을 알 수 있도록 공개 설정만 노출
create function public.public_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'link_anonymous_cases_on_login', private.setting_bool('link_anonymous_cases_on_login', false),
    'office_auto_approve', private.setting_bool('office_auto_approve', false))
$$;

revoke execute on function private.setting_bool(text, boolean), private.token_hash(text) from public, anon, authenticated;
revoke execute on function
  public.admin_set_setting(text, jsonb),
  public.submit_case_anon(text, text, text, public.building_type, text, numeric, text, jsonb, text, text, boolean, boolean),
  public.get_cases_by_tokens(text[]),
  public.withdraw_case_by_token(uuid, text),
  public.sign_contract_by_token(uuid, text, bigint),
  public.link_cases_to_me(text[]),
  public.public_settings()
from public, anon;
grant execute on function
  public.submit_case_anon(text, text, text, public.building_type, text, numeric, text, jsonb, text, text, boolean, boolean),
  public.get_cases_by_tokens(text[]),
  public.withdraw_case_by_token(uuid, text),
  public.sign_contract_by_token(uuid, text, bigint),
  public.public_settings()
to anon, authenticated;
grant execute on function public.admin_set_setting(text, jsonb), public.link_cases_to_me(text[]) to authenticated;
