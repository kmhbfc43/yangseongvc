-- 개인정보 제3자 제공 동의의 "제공받는 자"를 구체적으로 알리기 위해
-- 승인된 건축사사무소 목록(사업자 공개 정보만)을 로그인 없이 볼 수 있게 함.
create function public.public_offices()
returns table (name text, representative_name text, address text, phone text,
               service_sigungu text[], is_operator boolean)
language sql stable security definer set search_path = '' as $$
  select o.name, o.representative_name, o.address, o.phone, o.service_sigungu, o.is_operator
  from public.offices o
  where o.status = 'approved'
  order by o.is_operator desc, o.name
$$;
revoke execute on function public.public_offices() from public;
grant execute on function public.public_offices() to anon, authenticated;
