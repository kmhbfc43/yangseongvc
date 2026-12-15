-- ════════════════════════════════════════════════════════════════════════════
-- 2026-12-16 참여 건축사사무소(파트너) 구조
--  • 운영 사무소(대표 건축사의 사무소)가 플랫폼을 운영. 관리자(운영자·대표 건축사)가 사건을 배정.
--  • 참여 사무소는 열린 사건에 「수임 신청」(메모·예상 용역비·방문 가능일) → 관리자가 배정.
--    설정 case_auto_assign = true 이면 먼저 신청한 사무소에 바로 배정 (예전 선착순 방식).
--  • 관리자는 신청 없이도 운영 사무소나 다른 승인 사무소에 바로 배정·재배정 가능 (민원인 서명 전까지).
--  • 사무소 안에서는 대표·직원 구분 없음. 초대 코드로 동료 추가.
--  • 참여 사무소 이용약관 동의(버전 관리). 1단계 무료 — 돈이 오가는 기능 없음.
--  • 사무소 자격 서류(자격등록증·개설신고확인증) 비공개 저장소.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 설정 ───────────────────────────────────────────────────────────────────
insert into public.app_settings (key, value, description) values
  ('case_auto_assign', 'false', '켜면 먼저 수임 신청한 사무소에 바로 배정. 꺼 두면 관리자가 신청을 보고 배정'),
  ('partner_terms_version', '"2026-12-draft"', '참여 사무소 이용약관 현재 버전. 바꾸면 모든 참여 사무소가 다시 동의해야 수임 신청 가능')
on conflict (key) do nothing;

create function private.setting_text(p_key text, p_default text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select value #>> '{}' from public.app_settings where key = p_key), p_default)
$$;
revoke execute on function private.setting_text(text, text) from public, anon, authenticated;

create or replace function public.public_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'link_anonymous_cases_on_login', private.setting_bool('link_anonymous_cases_on_login', false),
    'office_auto_approve', private.setting_bool('office_auto_approve', false),
    'case_auto_assign', private.setting_bool('case_auto_assign', false),
    'partner_terms_version', private.setting_text('partner_terms_version', ''))
$$;

-- ── 사무소: 운영 사무소 표시, 소개, 약관 동의 ────────────────────────────────────
alter table public.offices add column is_operator boolean not null default false;
alter table public.offices add column intro text check (length(intro) <= 1000);
alter table public.offices add column partner_terms_version text;
alter table public.offices add column partner_terms_accepted_at timestamptz;
alter table public.offices add column partner_terms_accepted_by uuid references public.profiles (id);
create unique index offices_one_operator on public.offices (is_operator) where is_operator;

-- 신고번호·자격번호·이름은 관리자만 바꿈. 소속 건축사는 연락처·지역·소개만 수정 (대표·직원 구분 없음)
drop policy offices_owner_update on public.offices;
create policy offices_member_update on public.offices for update to authenticated
  using (private.is_admin() or id in (select private.my_memberships()))
  with check (private.is_admin() or id in (select private.my_memberships()));
revoke update on public.offices from authenticated;
grant update (address, phone, service_sigungu, intro) on public.offices to authenticated;

-- 운영 사무소 지정·약관 동의 컬럼은 함수로만 바뀌도록 트리거에서도 막음
create or replace function private.guard_office() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_admin() or current_setting('app.bypass_guard', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'pending'; new.dispatch_enabled := false; new.created_by := auth.uid();
    new.is_operator := false; new.partner_terms_version := null; new.partner_terms_accepted_at := null;
  elsif new.status is distinct from old.status or new.dispatch_enabled is distinct from old.dispatch_enabled
     or new.is_operator is distinct from old.is_operator then
    raise exception 'office_status_change_forbidden';
  end if;
  return new;
end $$;

-- ── 수임 신청 ───────────────────────────────────────────────────────────────
create type public.application_status as enum ('pending', 'accepted', 'declined', 'withdrawn');

create table public.case_applications (
  id             uuid primary key default gen_random_uuid(),
  case_id        uuid not null references public.cases (id) on delete cascade,
  office_id      uuid not null references public.offices (id) on delete cascade,
  -- 배정 후에도 신청 내역에서 사건을 알아볼 수 있게 (개인정보 아님: 접수번호와 가린 주소)
  case_no        text not null,
  address_public text not null,
  applied_by     uuid not null references public.profiles (id),
  note           text check (length(note) <= 1000),
  est_fee_krw    bigint check (est_fee_krw >= 0 and est_fee_krw <= 1000000000),
  earliest_visit date,
  status         public.application_status not null default 'pending',
  created_at     timestamptz not null default now(),
  decided_at     timestamptz,
  decided_by     uuid references public.profiles (id)
);
create unique index case_applications_one_pending on public.case_applications (case_id, office_id) where status = 'pending';
create index on public.case_applications (case_id);
create index on public.case_applications (office_id, status);

alter table public.case_applications enable row level security;
revoke all on public.case_applications from anon;
revoke insert, update, delete on public.case_applications from authenticated;
create policy applications_read on public.case_applications for select to authenticated
  using (private.is_admin() or office_id in (select private.my_memberships()));

-- 배정 공통 처리 (관리자 배정·자동 배정에서 사용)
create function private.assign_case(p_case uuid, p_office uuid, p_architect uuid, p_by text)
returns public.cases language plpgsql security definer set search_path = '' as $$
declare v public.cases; v_prev uuid;
begin
  select office_id into v_prev from public.cases where id = p_case for update;
  update public.cases
     set office_id = p_office, assigned_architect_id = p_architect, stage = 'claimed', claimed_at = now()
   where id = p_case and not locked
     -- 자동 배정은 아직 아무도 맡지 않은 사건만, 관리자는 계약 서명 전이면 재배정 가능
     and (stage = 'submitted' and office_id is null or (p_by = 'admin' and stage = 'claimed'))
     and not exists (select 1 from public.contracts k where k.case_id = p_case and k.citizen_signed_at is not null)
  returning * into v;
  if v.id is null then raise exception 'already_claimed'; end if;

  -- 다른 사무소로 바뀌면 이전 사무소가 낸 계약 제안은 무효
  if v_prev is distinct from p_office then
    delete from public.contracts where case_id = p_case and citizen_signed_at is null;
  end if;
  update public.case_applications set status = 'accepted', decided_at = now(), decided_by = auth.uid()
   where case_id = p_case and office_id = p_office and status = 'pending';
  update public.case_applications set status = 'declined', decided_at = now(), decided_by = auth.uid()
   where case_id = p_case and office_id <> p_office and status = 'pending';

  perform private.log(p_case, 'case_assigned',
    jsonb_build_object('office_id', p_office, 'previous_office_id', v_prev, 'by', p_by));
  return v;
end $$;
revoke execute on function private.assign_case(uuid, uuid, uuid, text) from public, anon, authenticated;

-- 1) 수임 신청 (참여 사무소). 자동 배정이 켜져 있으면 바로 배정.
create function public.apply_for_case(p_case uuid, p_office uuid, p_note text, p_est_fee bigint, p_earliest_visit date)
returns table (application_id uuid, assigned boolean)
language plpgsql security definer set search_path = '' as $$
declare o public.offices; v_app uuid; v_n int;
begin
  select o2.* into o from public.offices o2
   join public.office_members m on m.office_id = o2.id and m.user_id = auth.uid()
   where o2.id = p_office;
  if o.id is null or o.status <> 'approved' or not o.dispatch_enabled then raise exception 'office_not_dispatchable'; end if;
  if not o.is_operator and o.partner_terms_version is distinct from private.setting_text('partner_terms_version', '') then
    raise exception 'partner_terms_required';
  end if;
  if not exists (select 1 from public.cases where id = p_case and stage = 'submitted' and office_id is null and not locked) then
    raise exception 'already_claimed';
  end if;
  select count(*) into v_n from public.cases where office_id = p_office and stage = 'claimed';
  if v_n >= 10 then raise exception 'too_many_open_claims'; end if;
  select count(*) into v_n from public.case_applications where office_id = p_office and status = 'pending';
  if v_n >= 30 then raise exception 'too_many_applications'; end if;

  update public.case_applications
     set note = nullif(trim(p_note), ''), est_fee_krw = p_est_fee, earliest_visit = p_earliest_visit, applied_by = auth.uid()
   where case_id = p_case and office_id = p_office and status = 'pending'
  returning id into v_app;
  if v_app is null then
    insert into public.case_applications (case_id, office_id, case_no, address_public, applied_by, note, est_fee_krw, earliest_visit)
    select p_case, p_office, c.case_no, c.address_public, auth.uid(), nullif(trim(p_note), ''), p_est_fee, p_earliest_visit
      from public.cases c where c.id = p_case
    returning id into v_app;
    perform private.log(p_case, 'application_submitted', jsonb_build_object('office_id', p_office));
  end if;

  if private.setting_bool('case_auto_assign', false) then
    perform private.assign_case(p_case, p_office, auth.uid(), 'auto');
    return query select v_app, true;
  else
    return query select v_app, false;
  end if;
end $$;

-- 2) 신청 취소 (배정 전)
create function public.withdraw_application(p_application uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_case uuid;
begin
  update public.case_applications set status = 'withdrawn', decided_at = now(), decided_by = auth.uid()
   where id = p_application and status = 'pending' and office_id in (select private.my_memberships())
  returning case_id into v_case;
  if v_case is null then raise exception 'cannot_withdraw_application'; end if;
  perform private.log(v_case, 'application_withdrawn', jsonb_build_object('application_id', p_application));
end $$;

-- 3) 관리자 배정·재배정 (신청 없이도 가능, 민원인 서명 전까지)
create function public.admin_assign_case(p_case uuid, p_office uuid) returns public.cases
language plpgsql security definer set search_path = '' as $$
declare v_arch uuid;
begin
  if not private.is_admin() then raise exception 'admin_only'; end if;
  if not exists (select 1 from public.offices where id = p_office and status = 'approved') then
    raise exception 'office_not_dispatchable';
  end if;
  select applied_by into v_arch from public.case_applications
   where case_id = p_case and office_id = p_office and status = 'pending';
  return private.assign_case(p_case, p_office, v_arch, 'admin');
end $$;

-- 4) 관리자: 신청 거절
create function public.admin_decline_application(p_application uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_case uuid;
begin
  if not private.is_admin() then raise exception 'admin_only'; end if;
  update public.case_applications set status = 'declined', decided_at = now(), decided_by = auth.uid()
   where id = p_application and status = 'pending' returning case_id into v_case;
  if v_case is null then raise exception 'cannot_withdraw_application'; end if;
  perform private.log(v_case, 'application_declined', jsonb_build_object('application_id', p_application));
end $$;

-- 5) 관리자: 운영 사무소 지정 (한 곳만)
create function public.admin_set_operator(p_office uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin_only'; end if;
  update public.offices set is_operator = false where is_operator and id is distinct from p_office;
  if p_office is not null then
    update public.offices set is_operator = true where id = p_office and status = 'approved';
    if not found then raise exception 'office_not_dispatchable'; end if;
  end if;
  perform private.log(null, 'operator_set', jsonb_build_object('office_id', p_office));
end $$;

-- 6) 참여 사무소 이용약관 동의
create function public.accept_partner_terms(p_office uuid, p_version text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_version is distinct from private.setting_text('partner_terms_version', '') then raise exception 'terms_version_mismatch'; end if;
  if p_office not in (select private.my_memberships()) then raise exception 'forbidden'; end if;
  perform set_config('app.bypass_guard', 'on', true);
  update public.offices set partner_terms_version = p_version, partner_terms_accepted_at = now(),
         partner_terms_accepted_by = auth.uid() where id = p_office;
  perform set_config('app.bypass_guard', 'off', true);
  perform private.log(null, 'partner_terms_accepted', jsonb_build_object('office_id', p_office, 'version', p_version));
end $$;

-- 7) 수동 배정 모드에서는 바로 수임(claim_case) 대신 수임 신청
create or replace function public.claim_case(p_case uuid, p_office uuid) returns public.cases
language plpgsql security definer set search_path = '' as $$
declare v public.cases;
begin
  if not private.setting_bool('case_auto_assign', false) and not private.is_admin() then
    raise exception 'manual_assignment';
  end if;
  if private.setting_bool('case_auto_assign', false) then
    perform public.apply_for_case(p_case, p_office, null, null, null);
    select * into v from public.cases where id = p_case;
  else
    v := public.admin_assign_case(p_case, p_office);
  end if;
  return v;
end $$;

-- 8) 열린 요청 목록: 개인정보 없음, 주소 가림, 내 신청 상태 포함
drop function public.list_open_calls();
create function public.list_open_calls()
returns table (case_id uuid, case_no text, address_public text, sido text, sigungu text,
               building_type public.building_type, violation_summary text,
               est_violation_area numeric, completed_by_cutoff text, created_at timestamptz,
               self_check_total numeric, self_check_verdict text,
               my_application_id uuid, my_application_status public.application_status)
language sql stable security definer set search_path = '' as $$
  select c.id, c.case_no, c.address_public, c.sido, c.sigungu, c.building_type,
         c.violation_summary, c.est_violation_area, c.completed_by_cutoff, c.created_at,
         (c.intake #>> '{selfCheck,result,estimate,total}')::numeric,
         coalesce(c.intake #>> '{selfCheck,result,eligibility,verdict}', c.intake #>> '{selfCheck,input,verdict}'),
         a.id, a.status
  from public.cases c
  left join lateral (
    select x.id, x.status from public.case_applications x
    where x.case_id = c.id and x.office_id in (select private.my_memberships()) and x.status = 'pending'
    order by x.created_at desc limit 1
  ) a on true
  where c.stage = 'submitted' and c.office_id is null and not c.locked
    and exists (select 1 from public.office_members m join public.offices o on o.id = m.office_id
                where m.user_id = auth.uid() and o.status = 'approved' and o.dispatch_enabled)
  order by c.created_at
$$;

-- 수임 반환 시 그 사무소의 수락된 신청은 종료 처리
create or replace function public.release_case(p_case uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.cases
     set office_id = null, assigned_architect_id = null, stage = 'submitted', claimed_at = null
   where id = p_case and stage = 'claimed'
     and (office_id in (select private.my_office_ids()) or private.is_admin());
  if not found then raise exception 'cannot_release'; end if;
  delete from public.contracts where case_id = p_case;
  update public.case_applications set status = 'withdrawn', decided_at = now(), decided_by = auth.uid()
   where case_id = p_case and status = 'accepted';
  perform private.log(p_case, 'case_released');
end $$;

-- ── 동료 초대 (대표·직원 구분 없음) ─────────────────────────────────────────
create table public.office_invites (
  code_hash  bytea primary key,
  office_id  uuid not null references public.offices (id) on delete cascade,
  created_by uuid not null references public.profiles (id),
  expires_at timestamptz not null,
  used_by    uuid references public.profiles (id),
  used_at    timestamptz
);
alter table public.office_invites enable row level security;
revoke all on public.office_invites from anon, authenticated;

create function public.create_office_invite(p_office uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  if p_office not in (select private.my_memberships()) then raise exception 'forbidden'; end if;
  -- 헷갈리는 글자(0/O, 1/I) 없는 8자리
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
    into v_code from generate_series(1, 8);
  insert into public.office_invites (code_hash, office_id, created_by, expires_at)
  values (private.token_hash(v_code), p_office, auth.uid(), now() + interval '7 days');
  perform private.log(null, 'office_invite_created', jsonb_build_object('office_id', p_office));
  return v_code;
end $$;

create function public.join_office(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i public.office_invites;
begin
  if auth.uid() is null then raise exception 'auth_required'; end if;
  update public.office_invites set used_by = auth.uid(), used_at = now()
   where code_hash = private.token_hash(upper(trim(p_code))) and used_at is null and expires_at > now()
  returning * into i;
  if i.office_id is null then raise exception 'invite_invalid'; end if;
  insert into public.office_members (office_id, user_id, member_role) values (i.office_id, auth.uid(), 'staff')
  on conflict do nothing;
  if exists (select 1 from public.offices where id = i.office_id and status = 'approved') then
    perform set_config('app.bypass_guard', 'on', true);
    update public.profiles set role = 'architect' where id = auth.uid() and role = 'citizen';
    perform set_config('app.bypass_guard', 'off', true);
  end if;
  perform private.log(null, 'office_joined', jsonb_build_object('office_id', i.office_id));
  return i.office_id;
end $$;

-- 사무소에서 나가기 (본인). 마지막 한 명은 못 나감. 다른 사람 내보내기는 관리자만.
create function public.leave_office(p_office uuid, p_user uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := coalesce(p_user, auth.uid());
begin
  if v_user <> auth.uid() and not private.is_admin() then raise exception 'forbidden'; end if;
  if (select count(*) from public.office_members where office_id = p_office) <= 1 then raise exception 'last_member'; end if;
  delete from public.office_members where office_id = p_office and user_id = v_user;
  if not found then raise exception 'forbidden'; end if;
  perform private.log(null, 'office_left', jsonb_build_object('office_id', p_office, 'user_id', v_user));
end $$;

-- 같은 사무소 동료 이름은 볼 수 있게
create policy profiles_office_colleagues on public.profiles for select to authenticated
  using (id in (select m.user_id from public.office_members m where m.office_id in (select private.my_memberships())));

-- ── 사무소 자격 서류 (비공개) ────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('office-docs', 'office-docs', false, 10485760)  -- 10 MB
on conflict (id) do nothing;

create policy office_docs_read on storage.objects for select to authenticated
  using (bucket_id = 'office-docs'
         and (private.is_admin() or ((storage.foldername(name))[1])::uuid in (select private.my_memberships())));
create policy office_docs_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'office-docs'
              and ((storage.foldername(name))[1])::uuid in (select private.my_memberships()));
create policy office_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'office-docs' and (owner = auth.uid() or private.is_admin()));

-- ── 권한 ───────────────────────────────────────────────────────────────────
revoke execute on function
  public.apply_for_case(uuid, uuid, text, bigint, date),
  public.withdraw_application(uuid),
  public.admin_assign_case(uuid, uuid),
  public.admin_decline_application(uuid),
  public.admin_set_operator(uuid),
  public.accept_partner_terms(uuid, text),
  public.list_open_calls(),
  public.create_office_invite(uuid),
  public.join_office(text),
  public.leave_office(uuid, uuid)
from public, anon;
grant execute on function
  public.apply_for_case(uuid, uuid, text, bigint, date),
  public.withdraw_application(uuid),
  public.admin_assign_case(uuid, uuid),
  public.admin_decline_application(uuid),
  public.admin_set_operator(uuid),
  public.accept_partner_terms(uuid, text),
  public.list_open_calls(),
  public.create_office_invite(uuid),
  public.join_office(text),
  public.leave_office(uuid, uuid)
to authenticated;
