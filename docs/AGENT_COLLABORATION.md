# Several agents in one repo: problems and prospects

Written 2026-12-19, after PR #5 hit three conflicts in one hour.

## Who writes to this repo

| Writer | How it lands | Checks before landing |
|---|---|---|
| Claude (chat) — commits authored `Claude` | **pushes straight to `main`** | whatever it ran itself |
| Claude Code (cloud sessions) | branch `claude/…` → draft PR → merge | typecheck + tests in the session, Vercel preview build |
| People (`kmhbfc43`, others) | PR merges, sometimes direct commits | Vercel preview build |

Since 2026-12-17, most commits on `main` came from chat Claude, often minutes apart. Until 2026-12-19 nothing ran `npm run typecheck` or `npm test` on `main`; only Vercel built it. The **CI** check (below) now does.

## What went wrong (observed)

1. **Same spot in a shared file.** `src/app/globals.css` gets new styles appended at the end. Two writers appending at the same time conflicts every time, even though the changes are unrelated. PR #5 conflicted there twice within 3 minutes.
2. **Same migration number.** Both writers named their next migration `20261219000009_…`. Supabase uses that number as the migration's version, so `supabase db push` would reject or skip one. Tests didn't catch it, because the test harness applies files in name order and both names were valid.
3. **Fast-moving `main` vs a long-lived branch.** Three commits landed on `main` while PR #5 was open for about an hour. Each one meant re-merging, re-running the tests and rebuilding the preview.
4. **Overlapping features.** Both agents worked on the case-screen checklist (`7e86f95` added survey-item presets; PR #5 replaced the rest of the checklist). Neither knew the other was in that area.
5. **Shared counters.** `RULES_VERSION`, `CONSENT_VERSION` and the demo data version are bumped by hand. Two writers can bump to the same value for different changes.
6. **Direct pushes skip review.** A change on `main` is live on the next deploy with no second look. CI now runs on it, but only after it has landed.

## Rules from now on (cheap, do today)

- **One way into `main`: pull requests.** Chat Claude should push to a branch and open a PR too, like Claude Code does. If that's too slow, pick **one** agent that writes to `main` and have the other only open PRs.
- **Start from the latest `main`, keep PRs small, merge them quickly** — and only when **CI / check** is green. A PR open for minutes conflicts less than one open for an hour.
- **Say what you're working on before starting**, as a GitHub issue or a line in the PR title, so two agents don't take the same area.
- **New styles go in a new file**, not at the end of `globals.css`: a CSS file per feature (e.g. `src/app/guide/guide.css`) imported where it's used.
- **Migration names use the real time**, `YYYYMMDDHHMMSS_name.sql` (what `supabase migration new` produces), not a hand-counted sequence. `tests/db/migrations.test.ts` now fails if two migrations share a number.
- **Version counters include a short tag**, e.g. `2026-12-19.permit` instead of `2026-12-19.1`, so two bumps on the same day don't collide.

## CI check (in place)

`.github/workflows/ci.yml` runs `npm ci`, `npm run typecheck` and `npm test` on every pull request and every push to `main`, on Node 22. It needs no keys or Supabase: database tests use PGlite and the API tests use saved fixtures. A newer push to the same branch cancels the older run. It shows on each PR as the **CI / check** status next to Vercel's.

What it does and doesn't do:
- It **reports** a broken change; it doesn't **block** one. A direct push to `main` still goes live even when CI fails afterwards. Blocking needs branch protection (next table, first row).
- It doesn't build the site (Vercel does) or apply migrations.

If CI fails on your change, fix it before merging. If it fails on `main` too, the cause is already on `main`: fix that first, in its own small PR.

## Production database: applied migrations

Production (Supabase project `yangseong`) records each migration under the time it was **applied**, not the file name. Check `list_migrations` before applying, and add a row here when you apply one.

| Applied (UTC) | File | Applied by | Notes |
|---|---|---|---|
| 2026-12-19 08:32 | `20261219000009_offers_and_fee_requests.sql` | chat Claude | |
| 2026-12-19 ~08:45 | `20261219000010_submission_file_kinds.sql` | Claude Code (PR #5) | adds 10 `file_kind` values; applied **before** PR #5 merged so uploads work on deploy. Enum values can't be dropped without recreating the type |
| 2026-12-19 ~09:00 | `20261219085500_invite_code_rng.sql` | Claude Code (PR #7) | `create_office_invite`를 암호학적 난수로 교체 (`create or replace`만 — 데이터 변경 없음, 되돌리기 쉬움) |

## Prospects (worth setting up next)

| Step | Effort | What it prevents |
|---|---|---|
| Branch protection on `main`: require a PR and the **CI / check** status (GitHub → Settings → Branches → Add rule for `main`) | ~5 min, owner only | direct pushes that skip tests; merging a red PR |
| GitHub auto-merge on green PRs | ~5 min | PRs waiting on a person just to click merge; shorter windows for conflicts |
| Split `globals.css` by feature | one PR | most of the merge conflicts seen so far |
| One task list (GitHub issues) both agents read before starting | ongoing | duplicate or overlapping features |
| Apply migrations from CI after merge (`supabase db push`), not by hand | ~30 min plus a Supabase access token in GitHub secrets | code live before its migration (e.g. new file types failing to upload) |

Until branch protection is on, whoever merges a PR should check that its branch is up to date with `main` and that both **CI / check** and the Vercel preview are green.
