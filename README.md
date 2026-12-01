# Cairn

A multi-tenant knowledge base. A team uploads documents, asks questions in plain English, and gets an answer with the passages it came from. Each workspace's data is isolated by the database itself, not just by application code.

Built with Next.js 15 (App Router), TypeScript, Postgres + pgvector, Drizzle ORM, Auth.js and Tailwind.

## What it demonstrates

| Area | What's in the repo |
|---|---|
| **Multi-tenancy** | Postgres Row Level Security, forced on every tenant table. All tenant queries run through `withTenant()`, which drops to a non-superuser role and sets `app.tenant_id` for one transaction. A query with no `WHERE` clause still only sees one tenant. |
| **AI feature** | Retrieval-augmented answers: documents are chunked, embedded, stored in pgvector, and the closest passages are sent to the model. Answers stream to the browser and cite their sources. |
| **Auth and roles** | Auth.js (JWT sessions), email + password with bcrypt, optional GitHub OAuth. Owner / admin / member roles checked on the server and re-read from the database on every request. A user can belong to several workspaces and switch between them. |
| **Testing** | Vitest for units and database integration (42 tests, run on both embedded and real Postgres), Playwright for browser flows (10 tests), axe-core accessibility checks on every main page. |
| **CI/CD** | GitHub Actions: lint, typecheck, tests against embedded and real Postgres, e2e, Docker build and smoke test, CDK synth. Manual deploy workflow. |
| **Deploy** | Multi-stage Dockerfile, `docker-compose.yml` with pgvector Postgres, AWS CDK stack (Fargate + ALB + RDS + Secrets Manager). |
| **Observability** | Structured JSON logs (pino) with request IDs and no question text, `/api/health`, opt-in Sentry error reporting. |

## Run it

```bash
npm install
cp .env.example .env.local   # then set AUTH_SECRET
npm run dev                  # http://localhost:3000
npm run db:seed              # optional: demo@cairn.test / demo-password-123
```

With no `DATABASE_URL`, the app uses an embedded Postgres (PGlite, with pgvector) stored in `.data/`, so there is nothing to install. For a real server use the compose file:

```bash
AUTH_SECRET=$(openssl rand -base64 32) docker compose up --build
```

### Answer modes

| Env var set | Embeddings | Answers |
|---|---|---|
| neither | local feature-hashing (offline) | **Offline demo mode**: sentences picked from your documents, not written by a model. The UI says so. |
| `OPENAI_API_KEY` | `text-embedding-3-small` (256 dims) | OpenAI chat model (`OPENAI_CHAT_MODEL`, default `gpt-4o-mini`) |
| `ANTHROPIC_API_KEY` | OpenAI if set, else local | Anthropic model (`ANTHROPIC_MODEL`) |

Each chunk stores which embedder made its vector, and search only compares vectors from the same embedder. Switching providers means re-uploading documents.

## Tests

```bash
npm test                      # unit + database integration on embedded Postgres
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm test   # same suite on a real server with pgvector
npm run test:e2e              # builds the app, then drives it in Chromium
E2E_DATABASE_URL=postgres://... npm run test:e2e   # browser tests against a real server
```

If you already have a Chromium and don't want Playwright to download one, set `PW_CHROMIUM_PATH`.

What the suites check, in plain terms:

- **Isolation:** unfiltered `SELECT`, `UPDATE` and `DELETE` as one tenant touch only that tenant's rows; inserting a row for another tenant is rejected; no tenant set means no rows; the setting doesn't leak between transactions; retrieval never returns another tenant's text.
- **Roles:** members can't delete or manage the team; admins can't change owners; owners can't demote themselves.
- **Browser:** sign-up, sign-in failure, upload, ask, cited answer, "not found" answer, delete, two workspaces side by side, workspace switching, axe checks with no serious or critical WCAG 2 A/AA violations.

## Design decisions

- **RLS plus an app role, not just `WHERE tenant_id = ...`.** A forgotten filter is the classic multi-tenant bug. Here the database refuses to return other tenants' rows even if the query is wrong. The `users`, `tenants` and `memberships` tables are deliberately outside RLS because login has to read them before a tenant is known; those queries are written by hand and filtered explicitly.
- **Roles are read from the database on each request**, not baked into the JWT, so removing someone or changing a role takes effect immediately.
- **Retrieved text is treated as untrusted.** The system prompt tells the model not to follow instructions found in documents.
- **Hand-written, idempotent SQL migrations** (`src/db/migrations.ts`) that run at startup. Fine for this size; a larger team would move to versioned migrations.
- **The question text is never logged**, only its length, since questions can contain personal data.

## Honest limits

Verified in this repo's test runs: everything in the Tests section, on Postgres 16 with pgvector, the production build, and the standalone server the Docker image runs.

Written but **not exercised end to end** here, so treat as unverified until you try them:

- The OpenAI and Anthropic code paths (no API keys were used; only offline mode is covered by tests).
- GitHub OAuth sign-in (needs `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET`).
- Sentry reporting (needs `SENTRY_DSN`).
- Building the Docker image, `docker compose up`, and `cdk deploy`. The CDK stack does synthesise to a CloudFormation template, and CI builds and smoke-tests the image.

Known limitations: the rate limiter is in memory (use Redis behind several instances); the offline embedder matches shared words, not meaning; uploads are `.txt` / `.md` only, 200 KB max; PGlite handles one query at a time, so use real Postgres for anything beyond a demo; there is no member removal or invite-by-email flow yet.

## Layout

```
src/db/        schema, migrations, tenant helper, database client
src/lib/       chunking, embeddings, RAG, repository functions, roles, rate limit, logging
src/app/       pages, server actions, API routes (/api/ask, /api/health)
tests/unit/    Vitest
tests/e2e/     Playwright + axe
infra/         AWS CDK stack
.github/       CI and manual deploy workflows
```
