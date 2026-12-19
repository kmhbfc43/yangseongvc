-- ════════════════════════════════════════════════════════════════════════════
-- 2026-12-19 대표 건축사 요청: 배정 수락 단계와 보수 협의
--
--  1) 관리자 배정 요청 → 사무소 수락/거절 (assignment_offers)
--     • 수임 신청이 없는 사건(먼 지역 등)을 관리자가 골라 사무소에 맡길 때 쓴다.
--     • 사무소가 기한(설정 offer_response_hours, 기본 48시간) 안에 수락하면 배정, 거절하거나
--       기한이 지나면 사건은 그대로 열린 요청에 남는다.
--     • 계약 당사자는 그 사무소이므로, 사무소가 받겠다고 한 경우에만 배정한다 (명의대여 방지, 검토 G5-1).
--     • 이미 그 사무소가 수임 신청을 했거나(동의한 것), 운영 사무소이면 바로 배정한다.
--  2) 계약 전 보수 조정 요청 (fee_change_requests)
--     • 건축사가 계약을 제안하면 소유자는 서명하거나 「조정 요청」(희망 금액·사유)을 보낸다.
--     • 건축사는 금액을 고쳐 다시 제안하거나, 현재 금액을 유지하며 답한다. 모든 회차를 기록한다.
--     • 금액은 소유자가 서명할 때 확정된다 (서명하면 열린 요청은 닫힘).
--     • 설정 fee_change_max_requests: 사건당 조정 요청 횟수 상한 (0 = 제한 없음, 대표 건축사 결정 전 기본값)
-- ════════════════════════════════════════════════════════════════════════════

insert into public.app_settings (key, value, description) values
  ('offer_response_hours', '48', '관리자 배정 요청에 사무소가 수락·거절할 수 있는 시간(시간 단위). 지나면 요청이 만료되고 사건은 열린 요청에 남음'),
  ('fee_change_max_requests', '0', '계약 전 소유자가 보수 조정을 요청할 수 있는 횟수(사건당). 0이면 제한 없음')
on conflict (key) do nothing;

create function private.setting_int(p_key text, p_default int) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value #>> '{}')::int from public.app_settings where key = p_key and (value #>> '{}') ~ '^\d+$'), p_default)
$$;
revoke execute on function private.setting_int(text, int) from public, anon, authenticated;

-- ── 1) 배정 요청 ───────────────────────────────────────────────────────────
create type public.offer_status as enum ('pending', 'accepted', 'declined', 'expired', 'cancelled');

create table public.assignment_offers (
  id             uuid primary key default gen_random_uuid(),
  case_id        uuid not null references public.cases (id) on delete cascade,
  office_id      uuid not null references public.offices (id) on delete cascade,
  -- 사무소가 수락 전에 보는 정보: 접수번호와 가린 주소만 (연락처·전체 주소는 배정 뒤)
  case_no        text not null,
  address_public text not null,
  offered_by     uuid not null references public.profiles (id),
  note           text check (length(note) <= 500),
  expires_at     timestamptz not null,
  status         public.offer_status not null default 'pending',
  created_at     timestamptz not null default now(),
  decided_at     timestamptz,
  decided_by     uuid references public.profiles (id),
  decline_reason text check (length(decline_reason) <= 500)
);
-- 한 사건에 대기 중인 배정 요청은 하나만
create unique index assignment_offers_one_pending on public.assignment_offers (case_id) where status = 'pending';
create index on public.assignment_offers (office_id, status);

alter table public.assignment_offers enable row level security;
revoke all on public.assignment_offers from anon;
revoke insert, update, delete on public.assignment_offers from authenticated;
create policy offers_read on public.assignment_offers for select to authenticated
  using (private.is_admin() or office_id in (select private.my_memberships()));

-- 배정 공통 처리: 대기 중인 배정 요청도 함께 정리 (받은 사무소 = 수락, 다른 사무소 = 취소)
create or replace function private.assign_case(p_case uuid, p_office uuid, p_architect uuid, p_by text)
returns public.cases language plpgsql security definer set search_path = '' as $$
declare v public.cases; v_prev uuid;
begin
  select office_id into v_prev from public.cases where id = p_case for update;
  update public.cases
     set office_id = p_office, assigned_architect_id = p_architect, stage = 'claimed', claimed_at = now()
   where id = p_case and not locked
     -- 자동 배정·수락은 아직 아무도 맡지 않은 사건만, 관리자는 계약 서명 전이면 재배정 가능
     and (stage = 'submitted' and office_id is null or (p_by = 'admin' and stage = 'claimed'))
     and not exists (select 1 from public.contracts k where k.case_id = p_case and k.citizen_signed_at is not null)
  returning * into v;
  if v.id is null then raise exception 'already_claimed'; end if;

  if v_prev is distinct from p_office then
    delete from public.contracts where case_id = p_case and citizen_signed_at is null;
  end if;
  update public.case_applications set status = 'accepted', decided_at = now(), decided_by = auth.uid()
   where case_id = p_case and office_id = p_office and status = 'pending';
  update public.case_applications set status = 'declined', decided_at = now(), decided_by = auth.uid()
   where case_id = p_case and office_id <> p_office and status = 'pending';
  update public.assignment_offers set status = 'accepted', decided_at = now(), decided_by = auth.uid()
   where case_id = p_case and office_id = p_office and status = 'pending';
  update public.assignment_offers set status = 'cancelled', decided_at = now(), decided_by = auth.uid()
   where case_id = p_case and office_id <> p_office and status = 'pending';

  perform private.log(p_case, 'case_assigned',
    jsonb_build_object('office_id', p_office, 'previous_office_id', v_prev, 'by', p_by));
  return v;
end $$;
revoke execute on function private.assign_case(uuid, uuid, uuid, text) from public, anon, authenticated;

-- 관리자: 사무소에 배정 요청. 그 사무소가 이미 수임 신청했거나 운영 사무소면 바로 배정.
create function public.admin_offer_case(p_case uuid, p_office uuid, p_note text)
returns table (offer_id uuid, assigned boolean)
language plpgsql security definer set search_path = '' as $$
declare o public.offices; c public.cases; v_id uuid; v_app uuid;
begin
  if not private.is_admin() then raise exception 'admin_only'; end if;
  select * into o from public.offices where id = p_office;
  if o.id is null or o.status <> 'approved' then raise exception 'office_not_dispatchable'; end if;
  select * into c from public.cases where id = p_case for update;
  if c.id is null or c.stage <> 'submitted' or c.office_id is not null or c.locked then raise exception 'already_claimed'; end if;

  select applied_by into v_app from public.case_applications where case_id = p_case and office_id = p_office and status = 'pending';
  if v_app is not null or o.is_operator then
    perform private.assign_case(p_case, p_office, v_app, 'admin');
    return query select null::uuid, true;
    return;
  end if;

  update public.assignment_offers set status = 'cancelled', decided_at = now(), decided_by = auth.uid()
   where case_id = p_case and status = 'pending';
  insert into public.assignment_offers (case_id, office_id, case_no, address_public, offered_by, note, expires_at)
  values (p_case, p_office, c.case_no, c.address_public, auth.uid(), nullif(trim(p_note), ''),
          now() + make_interval(hours => greatest(1, private.setting_int('offer_response_hours', 48))))
  returning id into v_id;
  perform private.log(p_case, 'offer_sent', jsonb_build_object('office_id', p_office, 'offer_id', v_id));
  return query select v_id, false;
end $$;

-- 관리자: 대기 중인 배정 요청 취소
create function public.admin_cancel_offer(p_offer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_case uuid;
begin
  if not private.is_admin() then raise exception 'admin_only'; end if;
  update public.assignment_offers set status = 'cancelled', decided_at = now(), decided_by = auth.uid()
   where id = p_offer and status = 'pending' returning case_id into v_case;
  if v_case is null then raise exception 'offer_not_pending'; end if;
  perform private.log(v_case, 'offer_cancelled', jsonb_build_object('offer_id', p_offer));
end $$;

-- 사무소: 배정 요청 수락 또는 거절
create function public.respond_to_offer(p_offer uuid, p_accept boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare f public.assignment_offers; o public.offices; v_n int;
begin
  select * into f from public.assignment_offers where id = p_offer for update;
  if f.id is null or f.office_id not in (select private.my_memberships()) then raise exception 'forbidden'; end if;
  if f.status <> 'pending' then raise exception 'offer_not_pending'; end if;
  if f.expires_at < now() then raise exception 'offer_expired'; end if;

  if p_accept then
    select * into o from public.offices where id = f.office_id;
    if o.status <> 'approved' then raise exception 'office_not_dispatchable'; end if;
    select count(*) into v_n from public.cases where office_id = f.office_id and stage = 'claimed';
    if v_n >= 10 then raise exception 'too_many_open_claims'; end if;
    perform private.assign_case(f.case_id, f.office_id, auth.uid(), 'offer');
  else
    update public.assignment_offers
       set status = 'declined', decided_at = now(), decided_by = auth.uid(), decline_reason = nullif(trim(p_reason), '')
     where id = p_offer;
    perform private.log(f.case_id, 'offer_declined', jsonb_build_object('office_id', f.office_id, 'offer_id', p_offer));
  end if;
end $$;

-- ── 2) 보수 조정 요청 ───────────────────────────────────────────────────────
create type public.fee_request_status as enum ('open', 'answered', 'closed');

create table public.fee_change_requests (
  id                uuid primary key default gen_random_uuid(),
  case_id           uuid not null references public.cases (id) on delete cascade,
  round             int not null,                         -- 이 사건의 몇 번째 요청인지
  proposed_fee_krw  bigint not null,                      -- 요청 당시 제안 금액
  requested_fee_krw bigint check (requested_fee_krw >= 0 and requested_fee_krw <= 1000000000),
  reason            text check (length(reason) <= 1000),
  requested_by      uuid references public.profiles (id), -- 비로그인(쿠키) 접수는 비어 있음
  via               text not null check (via in ('account', 'cookie')),
  status            public.fee_request_status not null default 'open',
  created_at        timestamptz not null default now(),
  answered_at       timestamptz,
  answered_by       uuid references public.profiles (id),
  answer_fee_krw    bigint,                               -- 답할 때 정한 금액 (그대로면 같은 금액)
  answer_note       text check (length(answer_note) <= 1000),
  check (requested_fee_krw is not null or length(trim(coalesce(reason, ''))) > 0)
);
create unique index fee_change_requests_one_open on public.fee_change_requests (case_id) where status = 'open';
create index on public.fee_change_requests (case_id, round);

alter table public.fee_change_requests enable row level security;
revoke all on public.fee_change_requests from anon;
revoke insert, update, delete on public.fee_change_requests from authenticated;
create policy fee_requests_read on public.fee_change_requests for select to authenticated
  using (private.can_access_case(case_id));

-- 공통: 요청 만들기 (사건 행 v는 호출한 쪽에서 본인 확인을 마친 것)
create function private.open_fee_request(v public.cases, p_fee bigint, p_reason text, p_via text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare k public.contracts; v_round int; v_max int; v_id uuid;
begin
  select * into k from public.contracts where case_id = v.id;
  if v.stage <> 'claimed' or v.locked or k.case_id is null or k.architect_signed_at is null or k.citizen_signed_at is not null then
    raise exception 'fee_request_not_allowed';
  end if;
  if p_fee is null and length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'fee_request_empty'; end if;
  if p_fee is not null and (p_fee < 0 or p_fee > 1000000000) then raise exception 'fee_request_empty'; end if;
  if exists (select 1 from public.fee_change_requests where case_id = v.id and status = 'open') then
    raise exception 'fee_request_open';
  end if;
  select coalesce(max(round), 0) + 1 into v_round from public.fee_change_requests where case_id = v.id;
  v_max := private.setting_int('fee_change_max_requests', 0);
  if v_max > 0 and v_round > v_max then raise exception 'fee_request_limit'; end if;

  insert into public.fee_change_requests (case_id, round, proposed_fee_krw, requested_fee_krw, reason, requested_by, via)
  values (v.id, v_round, k.fee_krw, p_fee, nullif(trim(p_reason), ''), auth.uid(), p_via)
  returning id into v_id;
  perform private.log(v.id, 'fee_change_requested',
    jsonb_build_object('round', v_round, 'proposed_fee_krw', k.fee_krw, 'requested_fee_krw', p_fee, 'via', p_via));
  return v_id;
end $$;
revoke execute on function private.open_fee_request(public.cases, bigint, text, text) from public, anon, authenticated;

-- 소유자(로그인): 조정 요청
create function public.request_fee_change(p_case uuid, p_fee bigint, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v public.cases;
begin
  select * into v from public.cases where id = p_case for update;
  if v.id is null or v.applicant_id is distinct from auth.uid() then raise exception 'forbidden'; end if;
  return private.open_fee_request(v, p_fee, p_reason, 'account');
end $$;

-- 소유자(비로그인, 이 브라우저의 접수 토큰): 조정 요청
create function public.request_fee_change_by_token(p_case uuid, p_token text, p_fee bigint, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v public.cases;
begin
  select * into v from public.cases where id = p_case and access_token_hash = private.token_hash(p_token) for update;
  if v.id is null then raise exception 'forbidden'; end if;
  return private.open_fee_request(v, p_fee, p_reason, 'cookie');
end $$;

-- 비로그인 소유자: 내 사건들의 조정 요청 내역
create function public.get_fee_requests_by_tokens(p_tokens text[])
returns table (case_id uuid, round int, proposed_fee_krw bigint, requested_fee_krw bigint, reason text,
               status public.fee_request_status, created_at timestamptz, answered_at timestamptz,
               answer_fee_krw bigint, answer_note text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(array_length(p_tokens, 1), 0) > 20 then raise exception 'too_many_tokens'; end if;
  return query
  select r.case_id, r.round, r.proposed_fee_krw, r.requested_fee_krw, r.reason, r.status, r.created_at, r.answered_at,
         r.answer_fee_krw, r.answer_note
  from public.fee_change_requests r
  join public.cases c on c.id = r.case_id
  where c.access_token_hash in (select private.token_hash(t) from unnest(coalesce(p_tokens, '{}')) t)
  order by r.case_id, r.round;
end $$;

-- 건축사: 조정 요청에 답하기. 금액을 주면 그 금액으로 다시 제안, 비우면 현재 금액 유지.
create function public.answer_fee_request(p_case uuid, p_new_fee bigint, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.cases; k public.contracts; r public.fee_change_requests;
begin
  select * into v from public.cases where id = p_case for update;
  if v.id is null or v.office_id not in (select private.my_office_ids()) then raise exception 'forbidden'; end if;
  if v.stage <> 'claimed' or v.locked then raise exception 'cannot_propose'; end if;
  select * into r from public.fee_change_requests where case_id = p_case and status = 'open' for update;
  if r.id is null then raise exception 'no_open_fee_request'; end if;
  select * into k from public.contracts where case_id = p_case;
  if k.case_id is null then raise exception 'cannot_propose'; end if;
  if p_new_fee is not null and (p_new_fee < 0 or p_new_fee > 1000000000) then raise exception 'cannot_propose'; end if;

  if p_new_fee is not null and p_new_fee <> k.fee_krw then
    update public.contracts
       set fee_krw = p_new_fee, architect_signed_at = now(), architect_signed_by = auth.uid(),
           citizen_signed_at = null, citizen_signed_by = null
     where case_id = p_case;
    perform private.log(p_case, 'contract_proposed', jsonb_build_object('fee_krw', p_new_fee, 'terms', k.terms_version, 'round', r.round));
  end if;
  update public.fee_change_requests
     set status = 'answered', answered_at = now(), answered_by = auth.uid(),
         answer_fee_krw = coalesce(p_new_fee, k.fee_krw), answer_note = nullif(trim(p_note), '')
   where id = r.id;
  perform private.log(p_case, 'fee_change_answered',
    jsonb_build_object('round', r.round, 'fee_krw', coalesce(p_new_fee, k.fee_krw), 'changed', p_new_fee is not null and p_new_fee <> k.fee_krw));
end $$;

-- 건축사가 계약 제안 화면에서 다시 제안해도 열린 요청은 '답함'으로 닫힘
create or replace function public.propose_contract(p_case uuid, p_fee bigint, p_scope text, p_terms_version text)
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
  update public.fee_change_requests
     set status = 'answered', answered_at = now(), answered_by = auth.uid(), answer_fee_krw = p_fee
   where case_id = p_case and status = 'open';
  perform private.log(p_case, 'contract_proposed', jsonb_build_object('fee_krw', p_fee, 'terms', p_terms_version));
end $$;

-- 소유자가 서명하면(로그인·쿠키 모두) 열린 요청은 닫힘
create function private.close_fee_requests_on_sign() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.citizen_signed_at is not null and old.citizen_signed_at is null then
    update public.fee_change_requests set status = 'closed', answered_at = now()
     where case_id = new.case_id and status = 'open';
  end if;
  return new;
end $$;
create trigger contracts_close_fee_requests after update of citizen_signed_at on public.contracts
  for each row execute function private.close_fee_requests_on_sign();

-- 다른 사무소로 재배정되거나 반환되면(계약 삭제) 열린 요청도 닫힘
create function private.close_fee_requests_on_contract_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.fee_change_requests set status = 'closed', answered_at = now()
   where case_id = old.case_id and status = 'open';
  return old;
end $$;
create trigger contracts_delete_close_fee_requests after delete on public.contracts
  for each row execute function private.close_fee_requests_on_contract_delete();

-- ── 권한 ───────────────────────────────────────────────────────────────────
revoke execute on function
  public.admin_offer_case(uuid, uuid, text),
  public.admin_cancel_offer(uuid),
  public.respond_to_offer(uuid, boolean, text),
  public.request_fee_change(uuid, bigint, text),
  public.request_fee_change_by_token(uuid, text, bigint, text),
  public.get_fee_requests_by_tokens(text[]),
  public.answer_fee_request(uuid, bigint, text)
from public, anon;
grant execute on function
  public.admin_offer_case(uuid, uuid, text),
  public.admin_cancel_offer(uuid),
  public.respond_to_offer(uuid, boolean, text),
  public.request_fee_change(uuid, bigint, text),
  public.answer_fee_request(uuid, bigint, text)
to authenticated;
grant execute on function
  public.request_fee_change_by_token(uuid, text, bigint, text),
  public.get_fee_requests_by_tokens(text[])
to anon, authenticated;
revoke execute on function private.close_fee_requests_on_sign(), private.close_fee_requests_on_contract_delete() from public, anon, authenticated;
