# CLAUDE.md

Guide for AI agents working in this repo. Read `README.md` for the API table, deploy steps and security model.

## What this is

특정건축물 양성화 platform (「특정건축물 정리에 관한 특별조치법」, 법률 제21820호, filing window 2026.12.17 – 2028.06.16).
Citizens (민원인) submit cases; 건축사사무소 claim them, survey, contract and file.
Stack: Next.js 15 App Router · React 19 · Supabase (Postgres + RLS, Seoul) · TypeScript · zod · vitest · Vercel (`icn1`).

## Commands

```bash
npm ci               # install
npm run typecheck    # tsc --noEmit — must pass
npm test             # all tests; no Supabase or API keys needed
npm run test:db      # RLS / RPC tests only (PGlite)
npm run dev          # local app (needs .env.local for Supabase-backed pages)
npm run probe        # live public-API check — needs real keys and network access to the API hosts
```

Before you finish a change: `npm run typecheck && npm test`, both green. The **CI / check** GitHub Actions job (`.github/workflows/ci.yml`) runs the same on every PR and push to `main`.

## Where things live

- `src/domain/` — pure legal logic, no I/O. Test every change here in `tests/domain/`.
  - `rules.ts` — **every legal number lives here and nowhere else**, each with `source` and `status`.
    If you change a value, bump `RULES_VERSION` and update the matching row in `LEGAL_REVIEW.md`.
  - `stdValueTables.ts` — 시가표준액 index tables. `fees.ts`, `eligibility.ts`, `workflow.ts` use them.
- `src/integrations/` — clients for juso (`business.juso.go.kr`), 건축HUB (`apis.data.go.kr`), VWorld (`api.vworld.kr`).
  Response shapes are documented in `DATA_PROFILE.md`. Tests use fixtures in `tests/fixtures/`; never commit `tests/fixtures/live/`.
- `src/server/` — zod validation, service functions, error mapping. `src/app/api/` routes stay thin wrappers over these.
- `supabase/migrations/` — schema, RLS, RPCs. Add a **new** migration named with the real time (`YYYYMMDDHHMMSS_name.sql`); never edit one that was already applied.
- `src/demo/` — demo mode (cookie `demo=1`): admin/architect/my screens read in-browser sample data and never touch the DB.
  Sample data stays anonymised (예시 건축사사무소 A~C, 소유자 A~D, 인천 강화군 addresses). If you change its shape, bump the stored data version.

## Working alongside other agents

Other Claude sessions push to this repo at the same time — read `docs/AGENT_COLLABORATION.md`. In short: start from the latest `main`, keep PRs small, put new styles in a per-feature CSS file instead of appending to `globals.css`, and name migrations with the real time (`YYYYMMDDHHMMSS_name.sql`, unique — `tests/db/migrations.test.ts` checks).

## Rules that must not break

- Every table has RLS; `anon` reads nothing. Personal data stays in `case_contacts`.
- Request handlers use the user's session (anon key + RLS). Never use the service-role key in request code.
- `stage`, `office_id` and `locked` change only through the RPCs (`transition_case`, `claim_case`, `sign_contract`), never by a direct update.
- Money is always recomputed on the server from inputs; stored snapshots carry `rules_version`.
- Keys go only in `.env.local` or Vercel env vars, never in the repo, logs or test fixtures. Names are listed in `.env.example`.
- Registry data prefills inputs but stays marked "needs confirmation" when it disagrees with the citizen's answer.

## Conventions

- User-facing text is Korean, written plainly for non-experts. Use `src/josa.ts` for 조사 (을/를, 이/가) after variable words.
- Commit messages are in Korean: an area prefix, then what changed (e.g. `현장조사: …`, `QA: …`, `SEO: …`).
- Legal interpretation is the licensed architect's call. Don't invent legal values; add a `"practice"` or `"default"` status rule and a `LEGAL_REVIEW.md` item instead.
