-- ════════════════════════════════════════════════════════════════════════════
-- Public registry data (건축물대장 · 토지이용계획 · 공시지가) attached to cases
--  • cases.parcel / cases.pnu: which lot the case is about (from 도로명주소 API)
--  • registry_snapshots: immutable record of what the public APIs said, when.
--    Public data only — no personal data is stored here.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.cases add column parcel jsonb;          -- {sigunguCd,bjdongCd,platGbCd,bun,ji,pnu,jibunAddr,roadAddr,…}
alter table public.cases add column pnu text check (pnu ~ '^[0-9]{19}$');
create index on public.cases (pnu);

-- intake may carry the parcel chosen in the address search: copy it on insert
create function private.parcel_from_intake() returns trigger language plpgsql as $$
begin
  if new.parcel is null and new.intake ? 'parcel' then
    new.parcel := new.intake -> 'parcel';
  end if;
  if new.pnu is null and new.parcel ? 'pnu' and (new.parcel ->> 'pnu') ~ '^[0-9]{19}$' then
    new.pnu := new.parcel ->> 'pnu';
  end if;
  return new;
end $$;
create trigger cases_parcel before insert on public.cases for each row execute function private.parcel_from_intake();

-- the assigned office may correct the parcel during the survey
grant update (parcel, pnu) on public.cases to authenticated;

create table public.registry_snapshots (
  id            uuid primary key default gen_random_uuid(),
  case_id       uuid not null references public.cases (id) on delete cascade,
  fetched_at    timestamptz not null default now(),
  fetched_by    uuid not null references public.profiles (id) default auth.uid(),
  pnu           text not null check (pnu ~ '^[0-9]{19}$'),
  source_status jsonb not null,   -- per source: ok | empty | error | skipped (+ message)
  profile       jsonb not null,   -- normalized registry data (RegistryProfile)
  prefill       jsonb not null,   -- what was proposed to the architect (Prefill)
  completeness  numeric(3, 2) not null check (completeness between 0 and 1),
  rules_version text not null
);
create index on public.registry_snapshots (case_id, fetched_at desc);

alter table public.registry_snapshots enable row level security;
revoke all on public.registry_snapshots from anon;

create policy registry_read on public.registry_snapshots for select to authenticated
  using (private.can_access_case(case_id));

-- parties may record a snapshot while the case is open and unlocked; snapshots are never edited
create policy registry_insert on public.registry_snapshots for insert to authenticated
  with check (
    private.can_access_case(case_id)
    and fetched_by = auth.uid()
    and exists (select 1 from public.cases c where c.id = case_id and not c.locked
                and c.stage not in ('approved', 'rejected', 'withdrawn'))
  );
revoke update, delete on public.registry_snapshots from authenticated;

-- architect confirmation of prefilled values is stored on the case (building.prefillConfirmed)
