# BixyShop

Persian-first (fa-IR, RTL) digital game currency storefront. npm workspaces: `apps/web` (Vue 3 + Vite),
`apps/api` (Fastify + Drizzle + PostgreSQL 16), `packages/shared` (zod schemas, RBAC, phone/digit helpers).

- Run it: [docs/RUNNING.md](docs/RUNNING.md)
- Deploy (staging) on Coolify: [docs/DEPLOY-COOLIFY.md](docs/DEPLOY-COOLIFY.md) with `docker-compose.coolify.yaml`
- Product requirements: `Requirements.md`; engineering constraints: `IMPLEMENTATION_DECISIONS.md`
- Status: `PROJECT_STATUS.md`, `IMPLEMENTATION_STATUS.md`; Persian onboarding: `README_START_HERE_FA.md`

Mocks only: no real SMS, payment or KYC provider is connected.
