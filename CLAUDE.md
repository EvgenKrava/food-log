# CLAUDE.md

FoodLog — a public, phone-first PWA for counting calories and macros (БЖУ).

- Spec (source of truth): `docs/superpowers/specs/2026-10-15-foodlog-design.md`
- Plans: `docs/superpowers/plans/` (start with the roadmap)

## Layout

- `packages/contracts` — Zod schemas; the only source of API types (`z.infer`). No hand-written duplicates.
- `packages/domain` — pure business rules; imports only `@foodlog/contracts`; never the AWS SDK or infrastructure.
- `apps/api`, `apps/web`, `scripts/`, `infra/` arrive with plans 2–4.

## Rules

- TypeScript strict, never `any`; `type` aliases by default, `interface` only for ports.
- `erasableSyntaxOnly`: no enums, namespaces or constructor parameter properties — Node runs the sources directly.
- Relative imports end in `.ts`; internal packages are source-only (`exports` → `src/index.ts`), no build step.
- TypeScript stays on `~6.0` (typescript-eslint supports `< 6.1`).
- Code must also run on Node 24 (Lambda fallback runtime).
- TDD for domain logic; no TODO or stub code.
- Conventional commits; never add `Co-Authored-By` lines.

## Commands

- Install: `pnpm install`
- All gates: `pnpm turbo run lint typecheck test`
- One package: `pnpm --filter @foodlog/domain test`
- One file: `pnpm --filter @foodlog/domain test src/dish.test.ts`
- Format: `pnpm format`

## AWS

Profile `yevhenii`, region `us-east-1`. Run `unset AWS_BEARER_TOKEN_BEDROCK` before aws/terraform commands — a stale token in the shell breaks Bedrock calls.

Meal reminders: an hourly EventBridge rule calls the API Lambda (`{ "job": "reminders" }`), which pushes to
devices whose local time is 9, 14 or 19 unless that meal is already logged today, and at 9 also about weight not logged for 3 days or full weeks (`packages/domain/src/reminders.ts`). The push keys live in SSM
`/foodlog/push-keys`, created once by `scripts/ensure-push-keys.mjs`; replacing them cuts off every subscribed phone.

The assistant chat (`apps/api/src/assistant.ts`) runs on the Bedrock model in the Terraform variable
`assistant_model` through Converse, so switching the model needs no code. It only acts through its tools, which
work on the caller's own diary; the numbers in the reaction to a new weight come from `weight-note.ts`, not the model.
Streaming, background answers, Stop, retry and the live answer on the page come from the shared module
`@onlytools/ai-chat` (only-tools-core `packages/ai-chat`, installed by its release branch): change them there, not here.
A question starts a run, the same Lambda invoked asynchronously writes the answer, the page polls
`/assistant/run`, and a push goes out if nobody saw the answer (`answer-push.ts`).

Burned calories from Google Health: the person connects on the burned-calories page (`/health` is the return
address at Google), the API keeps a sealed refresh token under `USER#<uid>` / `HEALTH` and `POST /health/sync`
copies the last 7 days when the app opens. A number typed in by hand wins over Google's. The Google client and the
sealing key live in SSM `/foodlog/google-health`, written by `scripts/set-google-health.mjs <client JSON>`;
without that parameter the connect card stays hidden. Replacing the sealing key cuts every connected person off.
