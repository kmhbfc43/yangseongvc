-- 건축사가 각 단계를 이전 단계로 되돌릴 수 있게 (잘못 넘긴 단계 바로잡기)
-- src/domain/workflow.ts TRANSITIONS와 같아야 함 (tests/db/rls.test.ts 대조)
create or replace view private.transitions as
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
  ('claimed',      'withdrawn',    array['citizen']),
  -- 이전 단계로 (계약 체결 이후만. 계약 서명은 되돌리지 않음)
  ('surveying',    'contracted',   array['architect']),
  ('filed',        'surveying',    array['architect']),
  ('under_review', 'filed',        array['architect']),
  ('fine_issued',  'under_review', array['architect']),
  ('approved',     'fine_issued',  array['architect']),
  ('rejected',     'filed',        array['architect'])
) as t (from_stage, to_stage, roles);

create or replace function public.transition_case(p_case uuid, p_to public.case_stage, p_note text default null,
                                                  p_filed_at date default null)
returns public.cases language plpgsql security definer set search_path = '' as $$
declare v public.cases; v_role text; v_from public.case_stage;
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
  v_from := v.stage;

  if p_to = 'filed' and v_from = 'surveying' then
    -- 신고기간: 2026-12-17 ~ 2028-06-16 (특정건축물법 부칙 제1·2조)
    if p_filed_at is null then raise exception 'filed_at_required'; end if;
    if p_filed_at < date '2026-12-17' or p_filed_at > date '2028-06-16' then
      raise exception 'outside_filing_window';
    end if;
    update public.cases set stage = p_to, filed_at = p_filed_at where id = p_case returning * into v;
  elsif p_to = 'surveying' and v_from = 'filed' then
    -- 신고 전으로 되돌리면 신고일도 지움
    update public.cases set stage = p_to, filed_at = null where id = p_case returning * into v;
  else
    update public.cases set stage = p_to where id = p_case returning * into v;
  end if;

  perform private.log(p_case, 'stage_changed', jsonb_build_object('from', v_from, 'to', p_to, 'role', v_role, 'note', p_note,
    'back', array_position(enum_range(null::public.case_stage), p_to) < array_position(enum_range(null::public.case_stage), v_from)
            and v_from not in ('rejected', 'withdrawn')));
  return v;
end $$;
