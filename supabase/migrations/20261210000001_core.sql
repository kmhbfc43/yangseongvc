-- ════════════════════════════════════════════════════════════════════════════
-- 특정건축물 통합 양성화 플랫폼 — core schema
-- Principles:
--   • Every table has Row Level Security. No table is readable by `anon`.
--   • Personal data (성명·연락처·생년월일) lives only in case_contacts and is visible to
--     an architect office only after it has claimed the case.
--   • Stage changes, claiming and contracts go through SECURITY DEFINER functions so the
--     rules (first-come claim, legal stage order, filing window) cannot be bypassed.
-- ════════════════════════════════════════════════════════════════════════════

create schema if not exists private;

-- ── enums ───────────────────────────────────────────────────────────────────
create type public.user_role as enum ('citizen', 'architect', 'admin');
create type public.office_status as enum ('pending', 'approved', 'suspended');
create type public.case_stage as enum (
  'submitted', 'claimed', 'contracted', 'surveying', 'filed',
  'under_review', 'fine_issued', 'approved', 'rejected', 'withdrawn'
);
create type public.building_type as enum ('multi_unit', 'detached', 'multi_household');
create type public.file_kind as enum (
  'site_map', 'floor_plan', 'section_plan', 'site_photo', 'roadview_evidence',
  'survey_form', 'report_form', 'land_right', 'other'
);

-- ── profiles ────────────────────────────────────────────────────────────────
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        public.user_role not null default 'citizen',
  full_name   text not null default '',
  phone       text,
  created_at  timestamptz not null default now()
);

-- New auth user → citizen profile
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ── offices (건축사사무소) ───────────────────────────────────────────────────────
create table public.offices (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null,
  representative_name  text not null,
  architect_license_no text not null,           -- 건축사 자격번호
  office_reg_no        text not null,           -- 건축사사무소 신고번호
  address              text,
  phone                text,
  service_sigungu      text[] not null default '{}', -- 수임 희망 시·군·구
  status               public.office_status not null default 'pending',
  dispatch_enabled     boolean not null default false,
  created_by           uuid references public.profiles (id),
  created_at           timestamptz not null default now(),
  unique (office_reg_no)
);

create table public.office_members (
  office_id   uuid not null references public.offices (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  member_role text not null default 'staff' check (member_role in ('owner', 'staff')),
  primary key (office_id, user_id)
);

-- ── cases ───────────────────────────────────────────────────────────────────
create sequence public.case_no_seq;

create table public.cases (
  id                    uuid primary key default gen_random_uuid(),
  case_no               text not null unique default
                          'SP-' || to_char(now() at time zone 'Asia/Seoul', 'YYYY') || '-' ||
                          lpad(nextval('public.case_no_seq')::text, 5, '0'),
  applicant_id          uuid not null references public.profiles (id),
  office_id             uuid references public.offices (id),
  assigned_architect_id uuid references public.profiles (id),
  stage                 public.case_stage not null default 'submitted',
  -- location: full address is private to parties; address_public is what the dispatch pool shows
  address               text not null,
  address_public        text not null,
  sido                  text,
  sigungu               text,
  building_type         public.building_type,
  violation_summary     text,
  est_violation_area    numeric(10, 2),
  completed_by_cutoff   text check (completed_by_cutoff in ('yes', 'no', 'unknown')),
  intake                jsonb not null default '{}',  -- what the citizen typed (free-form, validated in app)
  building              jsonb not null default '{}',  -- architect survey data (areas, units, zones, road…)
  eligibility           jsonb,                         -- snapshot of checkEligibility()
  estimate_inputs       jsonb,                         -- inputs to estimateCase()
  estimate              jsonb,                         -- snapshot of estimateCase()
  rules_version         text,
  locked                boolean not null default false, -- admin lock
  filed_at              date,
  claimed_at            timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index on public.cases (stage) where office_id is null;
create index on public.cases (office_id);
create index on public.cases (applicant_id);

-- Personal data, kept apart from the case so the pool can never leak it.
create table public.case_contacts (
  case_id                uuid primary key references public.cases (id) on delete cascade,
  owner_name             text not null,
  owner_phone            text not null,
  owner_birth_date       date,          -- 신고서 기재용. 주민등록번호는 저장하지 않음
  owner_address          text,
  consent_privacy_at     timestamptz not null,  -- 개인정보 수집·이용 동의
  consent_third_party_at timestamptz not null   -- 수임 건축사사무소 제공 동의
);

create table public.contracts (
  case_id             uuid primary key references public.cases (id) on delete cascade,
  office_id           uuid not null references public.offices (id),
  fee_krw             bigint not null check (fee_krw >= 0),
  scope               text not null,
  terms_version       text not null,
  architect_signed_at timestamptz,
  architect_signed_by uuid references public.profiles (id),
  citizen_signed_at   timestamptz,
  citizen_signed_by   uuid references public.profiles (id),
  created_at          timestamptz not null default now()
);

create table public.case_files (
  id           uuid primary key default gen_random_uuid(),
  case_id      uuid not null references public.cases (id) on delete cascade,
  kind         public.file_kind not null,
  storage_path text not null unique,   -- '{case_id}/{uuid}-{filename}' in bucket case-files
  file_name    text not null,
  mime_type    text,
  size_bytes   bigint,
  uploaded_by  uuid not null references public.profiles (id) default auth.uid(),
  created_at   timestamptz not null default now()
);
create index on public.case_files (case_id);

create table public.audit_log (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  actor_id uuid,
  case_id  uuid references public.cases (id) on delete set null,
  action   text not null,
  detail   jsonb not null default '{}'
);
create index on public.audit_log (case_id);

-- ════════════════════════════════════════════════════════════════════════════
-- helper functions (private schema — not exposed through the API)
-- ════════════════════════════════════════════════════════════════════════════

create function private.my_role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = auth.uid()
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false)
$$;

-- offices the caller belongs to AND that are approved
create function private.my_office_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.office_id from public.office_members m
  join public.offices o on o.id = m.office_id
  where m.user_id = auth.uid() and o.status = 'approved'
$$;

-- all offices the caller belongs to (any status) — used inside policies to avoid RLS recursion
create function private.my_memberships(p_owner_only boolean default false) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select office_id from public.office_members
  where user_id = auth.uid() and (not p_owner_only or member_role = 'owner')
$$;

create function private.can_access_case(p_case uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.cases c
    where c.id = p_case
      and ( c.applicant_id = auth.uid()
         or c.office_id in (select private.my_office_ids())
         or private.is_admin() )
  )
$$;

create function private.log(p_case uuid, p_action text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor_id, case_id, action, detail) values (auth.uid(), p_case, p_action, p_detail)
$$;

-- Mirror of src/domain/workflow.ts TRANSITIONS (parity-tested)
create view private.transitions as
select * from (values
  ('submitted'::public.case_stage,  'claimed'::public.case_stage,      array['architect']::text[]),
  ('claimed',      'submitted',    array['architect']),
  ('claimed',      'contracted',   array['architect', 'citizen']),
  ('contracted',   'surveying',    array['architect']),
  ('surveying',    'filed',        array['architect']),
  ('filed',        'under_review', array['architect']),
  ('filed',        'rejected',     array['architect']),
  ('under_review', 'fine_issued',  array['architect']),
  ('under_review', 'rejected',     array['architect']),
  ('fine_issued',  'approved',     array['architect']),
  ('submitted',    'withdrawn',    array['citizen']),
  ('claimed',      'withdrawn',    array['citizen'])
) as t (from_stage, to_stage, roles);

create function private.allowed_transition(p_from public.case_stage, p_to public.case_stage, p_role text)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from private.transitions t
    where t.from_stage = p_from and t.to_stage = p_to
      and (p_role = 'admin' or p_role = any (t.roles))
  )
$$;

-- updated_at
create function private.touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger cases_touch before update on public.cases for each row execute function private.touch();

-- Profiles: only admins may change roles
create function private.guard_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.role is distinct from old.role and not private.is_admin()
     and current_setting('app.bypass_guard', true) is distinct from 'on' then
    raise exception 'role_change_forbidden';
  end if;
  return new;
end $$;
create trigger profiles_guard before update on public.profiles for each row execute function private.guard_profile();

-- Offices: status / dispatch flag only by admins; new offices always start pending
create function private.guard_office() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'pending'; new.dispatch_enabled := false; new.created_by := auth.uid();
  elsif new.status is distinct from old.status or new.dispatch_enabled is distinct from old.dispatch_enabled then
    raise exception 'office_status_change_forbidden';
  end if;
  return new;
end $$;
create trigger offices_guard before insert or update on public.offices for each row execute function private.guard_office();

-- ════════════════════════════════════════════════════════════════════════════
-- Row Level Security
-- ════════════════════════════════════════════════════════════════════════════
alter table public.profiles       enable row level security;
alter table public.offices        enable row level security;
alter table public.office_members enable row level security;
alter table public.cases          enable row level security;
alter table public.case_contacts  enable row level security;
alter table public.contracts      enable row level security;
alter table public.case_files     enable row level security;
alter table public.audit_log      enable row level security;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- profiles
create policy profiles_self_read on public.profiles for select to authenticated
  using (id = auth.uid() or private.is_admin());
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid() or private.is_admin()) with check (id = auth.uid() or private.is_admin());

-- offices: approved offices are listed publicly to signed-in users; members & admins see their own
create policy offices_read on public.offices for select to authenticated
  using (status = 'approved' or private.is_admin()
         or id in (select private.my_memberships()));
create policy offices_owner_update on public.offices for update to authenticated
  using (private.is_admin() or id in (select private.my_memberships(true)));
create policy offices_admin_insert on public.offices for insert to authenticated with check (private.is_admin());

create policy members_read on public.office_members for select to authenticated
  using (user_id = auth.uid() or private.is_admin()
         or office_id in (select private.my_memberships()));
create policy members_admin_write on public.office_members for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

-- cases: applicant, the claiming office, admin. (The pool goes through list_open_calls().)
create policy cases_read on public.cases for select to authenticated
  using (applicant_id = auth.uid()
         or office_id in (select private.my_office_ids())
         or private.is_admin());
create policy cases_office_update on public.cases for update to authenticated
  using ((office_id in (select private.my_office_ids()) and not locked
          and stage in ('claimed', 'contracted', 'surveying', 'filed', 'under_review', 'fine_issued'))
         or private.is_admin())
  with check ((office_id in (select private.my_office_ids()) and not locked) or private.is_admin());
-- Column-level: direct UPDATEs may only touch working data, never stage/ownership/lock.
revoke update on public.cases from authenticated;
grant update (building, eligibility, estimate_inputs, estimate, rules_version,
              violation_summary, est_violation_area, building_type) on public.cases to authenticated;
revoke insert, delete on public.cases from authenticated;

create policy contacts_read on public.case_contacts for select to authenticated
  using (private.can_access_case(case_id));
revoke insert, update, delete on public.case_contacts from authenticated;

create policy contracts_read on public.contracts for select to authenticated
  using (private.can_access_case(case_id));
revoke insert, update, delete on public.contracts from authenticated;

create policy files_read on public.case_files for select to authenticated
  using (private.can_access_case(case_id));
create policy files_insert on public.case_files for insert to authenticated
  with check (private.can_access_case(case_id) and uploaded_by = auth.uid()
              and not (select locked from public.cases where id = case_id));
create policy files_delete on public.case_files for delete to authenticated
  using (uploaded_by = auth.uid() or private.is_admin());

create policy audit_read on public.audit_log for select to authenticated
  using (private.is_admin() or (case_id is not null and private.can_access_case(case_id)));
revoke insert, update, delete on public.audit_log from authenticated;

grant usage on schema private to authenticated;
grant execute on function private.my_role(), private.is_admin(), private.my_office_ids(),
  private.my_memberships(boolean), private.can_access_case(uuid) to authenticated;
revoke execute on function private.log(uuid, text, jsonb) from public, anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- RPCs (called from the app server)
-- ════════════════════════════════════════════════════════════════════════════

-- "서울특별시 서초구 언남로11길 7-19" → "서울특별시 서초구 언남로11길" (drop building number)
create function private.mask_address(p text) returns text language sql immutable as $$
  select trim(regexp_replace(p, '\s*(산\s*)?[0-9]+(-[0-9]+)?(번지)?(\s.*)?$', ''))
$$;

-- 1) 민원인 상담 접수
create function public.submit_case(
  p_address text, p_sido text, p_sigungu text,
  p_building_type public.building_type, p_violation_summary text, p_est_violation_area numeric,
  p_completed_by_cutoff text, p_intake jsonb,
  p_owner_name text, p_owner_phone text,
  p_consent_privacy boolean, p_consent_third_party boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'auth_required'; end if;
  if not (p_consent_privacy and p_consent_third_party) then raise exception 'consent_required'; end if;
  if length(trim(coalesce(p_address, ''))) < 5 then raise exception 'address_required'; end if;
  if length(trim(coalesce(p_owner_name, ''))) = 0 or length(trim(coalesce(p_owner_phone, ''))) < 9 then
    raise exception 'contact_required'; end if;

  insert into public.cases (applicant_id, address, address_public, sido, sigungu, building_type,
                            violation_summary, est_violation_area, completed_by_cutoff, intake)
  values (auth.uid(), trim(p_address), private.mask_address(trim(p_address)), p_sido, p_sigungu,
          p_building_type, p_violation_summary, p_est_violation_area, p_completed_by_cutoff,
          coalesce(p_intake, '{}'))
  returning id into v_id;

  insert into public.case_contacts (case_id, owner_name, owner_phone, consent_privacy_at, consent_third_party_at)
  values (v_id, trim(p_owner_name), trim(p_owner_phone), now(), now());

  perform private.log(v_id, 'case_submitted');
  return v_id;
end $$;

-- 2) 배차 대기열 — no personal data, masked address
create function public.list_open_calls()
returns table (case_id uuid, case_no text, address_public text, sido text, sigungu text,
               building_type public.building_type, violation_summary text,
               est_violation_area numeric, completed_by_cutoff text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.case_no, c.address_public, c.sido, c.sigungu, c.building_type,
         c.violation_summary, c.est_violation_area, c.completed_by_cutoff, c.created_at
  from public.cases c
  where c.stage = 'submitted' and c.office_id is null
    and exists (select 1 from public.office_members m join public.offices o on o.id = m.office_id
                where m.user_id = auth.uid() and o.status = 'approved' and o.dispatch_enabled)
  order by c.created_at
$$;

-- 3) 수임 (선착순, 원자적)
create function public.claim_case(p_case uuid, p_office uuid) returns public.cases
language plpgsql security definer set search_path = '' as $$
declare v public.cases; v_open int;
begin
  if not exists (select 1 from public.office_members m join public.offices o on o.id = m.office_id
                 where m.user_id = auth.uid() and m.office_id = p_office
                   and o.status = 'approved' and o.dispatch_enabled) then
    raise exception 'office_not_dispatchable';
  end if;
  -- anti-hoarding: an office may hold at most 10 claimed-but-uncontracted cases
  select count(*) into v_open from public.cases where office_id = p_office and stage = 'claimed';
  if v_open >= 10 then raise exception 'too_many_open_claims'; end if;

  update public.cases
     set office_id = p_office, assigned_architect_id = auth.uid(), stage = 'claimed', claimed_at = now()
   where id = p_case and stage = 'submitted' and office_id is null and not locked
  returning * into v;
  if v.id is null then raise exception 'already_claimed'; end if;

  perform private.log(p_case, 'case_claimed', jsonb_build_object('office_id', p_office));
  return v;
end $$;

-- 4) 수임 포기 (계약 전)
create function public.release_case(p_case uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.cases
     set office_id = null, assigned_architect_id = null, stage = 'submitted', claimed_at = null
   where id = p_case and stage = 'claimed'
     and (office_id in (select private.my_office_ids()) or private.is_admin());
  if not found then raise exception 'cannot_release'; end if;
  delete from public.contracts where case_id = p_case;
  perform private.log(p_case, 'case_released');
end $$;

-- 5) 용역계약: 건축사 제안(서명) → 민원인 서명 → contracted
create function public.propose_contract(p_case uuid, p_fee bigint, p_scope text, p_terms_version text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.cases;
begin
  select * into v from public.cases where id = p_case;
  if v.id is null or v.stage <> 'claimed' or v.locked
     or v.office_id not in (select private.my_office_ids()) then
    raise exception 'cannot_propose';
  end if;
  insert into public.contracts (case_id, office_id, fee_krw, scope, terms_version, architect_signed_at, architect_signed_by)
  values (p_case, v.office_id, p_fee, p_scope, p_terms_version, now(), auth.uid())
  on conflict (case_id) do update
    set fee_krw = excluded.fee_krw, scope = excluded.scope, terms_version = excluded.terms_version,
        architect_signed_at = now(), architect_signed_by = auth.uid(),
        citizen_signed_at = null, citizen_signed_by = null;   -- terms changed → citizen must re-sign
  perform private.log(p_case, 'contract_proposed', jsonb_build_object('fee_krw', p_fee, 'terms', p_terms_version));
end $$;

create function public.sign_contract(p_case uuid, p_fee_seen bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.cases; k public.contracts;
begin
  select * into v from public.cases where id = p_case;
  select * into k from public.contracts where case_id = p_case;
  if v.id is null or v.applicant_id <> auth.uid() or v.stage <> 'claimed' or k.case_id is null
     or k.architect_signed_at is null then
    raise exception 'cannot_sign';
  end if;
  -- guard against signing a fee that changed after the citizen loaded the page
  if k.fee_krw <> p_fee_seen then raise exception 'contract_changed'; end if;
  update public.contracts set citizen_signed_at = now(), citizen_signed_by = auth.uid() where case_id = p_case;
  update public.cases set stage = 'contracted' where id = p_case;
  perform private.log(p_case, 'contract_signed', jsonb_build_object('fee_krw', k.fee_krw));
end $$;

-- 6) 일반 단계 전환
create function public.transition_case(p_case uuid, p_to public.case_stage, p_note text default null,
                                       p_filed_at date default null)
returns public.cases language plpgsql security definer set search_path = '' as $$
declare v public.cases; v_role text;
begin
  select * into v from public.cases where id = p_case for update;
  if v.id is null then raise exception 'not_found'; end if;

  if private.is_admin() then v_role := 'admin';
  elsif v.applicant_id = auth.uid() then v_role := 'citizen';
  elsif v.office_id in (select private.my_office_ids()) then v_role := 'architect';
  else raise exception 'forbidden';
  end if;

  if v.locked and v_role <> 'admin' then raise exception 'case_locked'; end if;
  -- these two have dedicated functions with extra checks
  if p_to = 'claimed' or (v.stage = 'claimed' and p_to in ('submitted', 'contracted')) then
    raise exception 'use_dedicated_function';
  end if;
  if not private.allowed_transition(v.stage, p_to, v_role) then
    raise exception 'transition_not_allowed: % -> % (%)', v.stage, p_to, v_role;
  end if;

  if p_to = 'filed' then
    -- 신고기간: 2026-12-17 ~ 2028-06-16 (특정건축물법 부칙 제1·2조)
    if p_filed_at is null then raise exception 'filed_at_required'; end if;
    if p_filed_at < date '2026-12-17' or p_filed_at > date '2028-06-16' then
      raise exception 'outside_filing_window';
    end if;
    update public.cases set stage = p_to, filed_at = p_filed_at where id = p_case returning * into v;
  else
    update public.cases set stage = p_to where id = p_case returning * into v;
  end if;

  perform private.log(p_case, 'stage_changed', jsonb_build_object('to', p_to, 'role', v_role, 'note', p_note));
  return v;
end $$;

-- 7) 사무소 등록 신청 (건축사) → 관리자 승인
create function public.register_office(p_name text, p_rep text, p_license text, p_reg_no text,
                                       p_address text, p_phone text, p_sigungu text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'auth_required'; end if;
  insert into public.offices (name, representative_name, architect_license_no, office_reg_no, address, phone,
                              service_sigungu, status, dispatch_enabled, created_by)
  values (p_name, p_rep, p_license, p_reg_no, p_address, p_phone, coalesce(p_sigungu, '{}'), 'pending', false, auth.uid())
  returning id into v_id;
  insert into public.office_members (office_id, user_id, member_role) values (v_id, auth.uid(), 'owner');
  perform private.log(null, 'office_registered', jsonb_build_object('office_id', v_id, 'reg_no', p_reg_no));
  return v_id;
end $$;

-- 8) 관리자 기능
create function public.admin_review_office(p_office uuid, p_status public.office_status, p_dispatch boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin_only'; end if;
  update public.offices set status = p_status, dispatch_enabled = (p_status = 'approved' and p_dispatch)
   where id = p_office;
  if p_status = 'approved' then
    perform set_config('app.bypass_guard', 'on', true);
    update public.profiles set role = 'architect'
     where id in (select user_id from public.office_members where office_id = p_office) and role = 'citizen';
  end if;
  perform private.log(null, 'office_reviewed', jsonb_build_object('office_id', p_office, 'status', p_status, 'dispatch', p_dispatch));
end $$;

create function public.admin_set_lock(p_case uuid, p_locked boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin_only'; end if;
  update public.cases set locked = p_locked where id = p_case;
  perform private.log(p_case, case when p_locked then 'case_locked' else 'case_unlocked' end);
end $$;

-- RPC permissions: signed-in users only
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.submit_case(text, text, text, public.building_type, text, numeric, text, jsonb, text, text, boolean, boolean),
  public.list_open_calls(),
  public.claim_case(uuid, uuid),
  public.release_case(uuid),
  public.propose_contract(uuid, bigint, text, text),
  public.sign_contract(uuid, bigint),
  public.transition_case(uuid, public.case_stage, text, date),
  public.register_office(text, text, text, text, text, text, text[]),
  public.admin_review_office(uuid, public.office_status, boolean),
  public.admin_set_lock(uuid, boolean)
to authenticated;
