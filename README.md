# 특정건축물 통합 양성화 실무 플랫폼 — backend

Connects 민원인 (building owners) with 건축사사무소 for 양성화 under 「특정건축물 정리에 관한 특별조치법」 (법률 제21820호, 2026.12.17 – 2028.06.16).

**Stack:** Next.js 15 (API routes) · Supabase (Postgres + Auth + Storage, Seoul region) · TypeScript · Vercel.

## Layout

```
src/domain/          Pure legal logic, no I/O. The heart of the product.
  registry.ts        public registry data → prefilled eligibility inputs (+ source, needs-confirmation)
src/integrations/    juso (주소), buildingHub (건축물대장), vworld (토지) clients — see DATA_PROFILE.md
  rules.ts           ← every legal number, with its source and review status (one file to review)
  eligibility.ts     적용대상 판정 (제3조, 제6조)
  fees.ts            시가표준액 → 이행강제금 1회분 (건축법 제80조) → 과태료 5회분 (제9조) → 취득세 → 주차장 (제7조)
  workflow.ts        case stages + who may move them
supabase/migrations/ schema, row-level security, RPC functions, storage bucket
src/server/          request validation (zod), service functions, error mapping
src/app/api/         HTTP routes (thin wrappers)
tests/domain/        engine tests with worked examples
tests/db/            access-rule tests run against real Postgres (PGlite) with Supabase stubs
LEGAL_REVIEW.md      checklist for the licensed architect
```

## Security model

- Every table has RLS; `anon` can read nothing.
- Personal data (성명·연락처·생년월일) is in `case_contacts`, visible only to the applicant, the office that claimed the case, and admins.
- Architects see unclaimed cases only through `list_open_calls()`: masked address, no personal data.
- Claiming is atomic and first-come (`claim_case`); an office may hold ≤10 uncontracted claims.
- `stage`, `office_id`, `locked` cannot be updated directly (column grants); they change only via `transition_case` / `claim_case` / `sign_contract`, which enforce the legal order and the filing window.
- The citizen signs a contract only if the fee they saw equals the stored fee.
- Money is always recomputed on the server from inputs; snapshots store `rules_version`.
- Request handlers use the user's session (anon key + RLS), never the service-role key.

## API

| Method | Path | Who | What |
|---|---|---|---|
| POST | /api/estimate/preview | anyone | eligibility + fee estimate, nothing stored |
| POST | /api/cases | anyone | 상담 접수 (consents required). Signed out → cookie token (httpOnly `yc_cases`, SHA-256 in DB); signed in → account |
| GET | /api/cases | signed-in | my cases (role-scoped by RLS) |
| GET | /api/cases/:id | parties | case + contact + contract + files + log |
| GET | /api/calls | approved architect | dispatch pool |
| POST | /api/cases/:id/claim | architect | first-come claim `{officeId}` |
| POST | /api/cases/:id/release | architect | return to pool (before contract) |
| PUT | /api/cases/:id/survey | assigned architect | save survey; server recomputes eligibility + fees |
| POST | /api/cases/:id/contract | assigned architect | propose / re-propose contract |
| POST | /api/cases/:id/contract/sign | applicant | sign `{feeSeen}` → stage `contracted` |
| POST | /api/cases/:id/contract/adjust | applicant | before signing: ask to change the fee `{feeKrw?, reason?}` (cookie token or account); one open request at a time, setting `fee_change_max_requests` |
| POST | /api/cases/:id/contract/answer | assigned architect | answer the open fee request `{newFeeKrw?, note?}` — new fee re-proposes, empty keeps the fee |
| POST | /api/cases/:id/stage | parties | `{to, note?, filedAt?}` |
| GET | /api/address?q= | anyone | 도로명주소 search → candidates + parcel codes (PNU) |
| POST | /api/lookup | signed-in | registry preview for a parcel (nothing stored) |
| POST | /api/cases/:id/registry | parties | 공공자료 일괄 불러오기: 건축물대장·토지(임야)대장·토지이용계획·지적 경계·공시지가·주택가격, store immutable snapshot, return prefill + five-section bundle |
| GET | /api/cases/:id/registry | parties | latest snapshot as prefill + bundle (no new calls), or null |
| PUT | /api/cases/:id/plan | office | 변경 후 양성화 내역 (현장조사 전 예비 입력) → `building.plan`; seeds the survey's violations, no money computed |
| GET | /api/my-cases | anyone | citizen: cases from this browser's cookie + signed-in account |
| POST | /api/cases/:id/withdraw | applicant | withdraw before contract (cookie token or account) |
| POST | /api/me/link-cases | signed-in | move cookie cases into the account (setting `link_anonymous_cases_on_login`) |
| GET | /api/settings | anyone | public settings |
| GET/POST | /api/admin/settings | admin | `office_auto_approve`, `office_auto_dispatch`, `link_anonymous_cases_on_login`, `case_auto_assign`, `offer_response_hours`, `fee_change_max_requests` |
| POST | /api/offices | signed-in | register office (auto-approved or pending, per setting) |
| POST | /api/admin/offices/:id | admin | approve / suspend / dispatch on-off |
| POST | /api/admin/cases/:id/lock | admin | lock / unlock |
| POST | /api/admin/cases/:id/offer | admin | 배정 요청 `{officeId, note?}`: the office must accept within `offer_response_hours`; offices that already applied and the operator office are assigned at once |
| POST | /api/admin/offers/:id/cancel | admin | cancel a pending 배정 요청 |
| POST | /api/partner/offers/:id | office member | accept / decline a 배정 요청 `{accept, reason?}` |

## Run

```bash
npm install
npm test            # engine + database access tests (no Supabase needed)
npm run typecheck
cp .env.example .env.local   # fill in Supabase URL + anon key
npx supabase db push         # apply migrations to your Supabase project
npm run dev
```

## Not built yet

Login screens (Kakao / email), all UI, file upload UI, PDF generation of 별지 제1·2호서식, notifications (SMS/Kakao 알림톡), payments, rate limiting on the public endpoints, per-municipality ordinance table, first live run of the public APIs (`npm run probe`).

## Deploy (Vercel)

1. Import this GitHub repo in Vercel (Framework: Next.js; no build settings needed).
   `vercel.json` pins functions to **Seoul (`icn1`)** — juso and VWorld may refuse calls from overseas IPs.
2. Project → Settings → Environment Variables: copy every name from `.env.example`.
   Keys go only here, never in the repo. Supabase can stay empty at first: address search works without it.
3. Deploy, then note the production domain (e.g. `yangseong.vercel.app` or your own domain).
4. **VWorld:** register that exact domain on the VWorld key (vworld.kr → 인증키 관리) and set
   `VWORLD_DOMAIN` to the same value. Redeploy.
5. Check: `GET /api/health` shows which keys are set and `region: icn1`.
   With `HEALTH_TOKEN` set: `curl -H "x-health-token: …" https://<domain>/api/health?deep=1` calls every source once
   on a fixed sample parcel and reports ok / empty / error per source.

## Supabase (production)

Project `yangseong`, Seoul (`ap-northeast-2`), migrations 0001–0005 applied 2026-12-15.
Citizens may submit without login (cookie token); Kakao login is optional (enable the provider in
Supabase → Authentication → Providers → Kakao). First admin: after your dad signs up, run
`select set_config('app.bypass_guard','on',true); update public.profiles set role='admin' where id='<user id>';`
