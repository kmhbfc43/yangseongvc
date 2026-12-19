-- 보안 점검 2026-12-19: 초대 코드를 암호학적으로 안전한 난수로 생성
-- 기존 random()은 예측 가능한 의사난수라 코드 추측 여지가 있었음.
-- gen_random_uuid()(강한 난수원)의 바이트를 32자 알파벳에 대응시킴 — 256이 32로 나누어떨어져 편향 없음.
create or replace function public.create_office_invite(p_office uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text := ''; v_hex text;
begin
  if p_office not in (select private.my_memberships()) then raise exception 'forbidden'; end if;
  -- 헷갈리는 글자(0/O, 1/I) 없는 8자리
  v_hex := replace(gen_random_uuid()::text, '-', '');  -- 16 random bytes
  for i in 1..8 loop
    v_code := v_code || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
      (('x' || substr(v_hex, i * 2 - 1, 2))::bit(8)::int % 32) + 1, 1);
  end loop;
  insert into public.office_invites (code_hash, office_id, created_by, expires_at)
  values (private.token_hash(v_code), p_office, auth.uid(), now() + interval '7 days');
  perform private.log(null, 'office_invite_created', jsonb_build_object('office_id', p_office));
  return v_code;
end $$;
