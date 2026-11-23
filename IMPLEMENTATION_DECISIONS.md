# BixyShop — Engineering Implementation Decisions

**Status:** Initial engineering defaults; commercial/legal integration choices not approved.  
**Project:** Persian-first digital game-currency retailer for Iran.

## Precedence
Approved engineering rules in this document > `Requirements.md` > current prompt > existing conventions. A lower level may not weaken security, monetary accuracy, KYC or publisher approval gates. When a decision changes, document it in `DECISIONS.md` rather than silently replacing source material.

## Chosen implementation baseline
- Frontend: Vue 3, Vite, Vue Router, TypeScript, mobile-first RTL design system.
- API/backend: Node.js LTS + Fastify + TypeScript modular monolith; schema-validated contracts.
- Database: **PostgreSQL 16+ with Drizzle ORM/migrations**, selected instead of the old Dragon starter's MongoDB because BixyShop's order/payment/inventory/quote data benefits from relational constraints and atomic transactions. This is a proposed BixyShop engineering choice, not a prescription from the PRD.
- Development: Docker Compose web, api, db; optional background worker; don't expose database host port by default. Never overwrite `.env` or use real credentials in version control.
- Persist IRR amounts as signed 64-bit integers, convert to string at JavaScript JSON boundaries when needed; use decimal arithmetic for USD rates and per-unit costs. Toman only in explicitly labeled UI units. No customer USD payments.
- Shared API types/schemas; server-side permissions, audit, idempotency and versioned financial/identity decisions.

## Third parties — MOCK BY DEFAULT
- SMS: deterministic mock with protected local test inbox; production provider undecided. Do not send real SMS by default.
- Payments: deterministic mock with failure/delay/replay/signature variants. ZarinPal/NextPay are *candidates*, not endorsed/contracted. LIVE_PAYMENT_ENABLED defaults false.
- KYC: deterministic mock + manual workflow; approved mobile-to-national-ID matching vendor/contract pending. No real national identity transmission in mock mode.
- Support: BixyShop-owned tickets mandatory; SupportAdapter + Chatwoot (self-hosted preferred evaluation target), with local provider alternatives to evaluate. Live chat provider outage must not block tickets.
- Suppliers/delivery: manual approved delivery for MVP; do not invent publisher/supplier authorization or store game passwords. Production listing/purchase requires evidence and PSP eligibility.

## Privacy and launch controls
- No claim of legally binding thresholds, retention times, minimum customer age or publisher permissions until Iran-specific legal review. Business owner must approve numeric KYC thresholds, product and payment category, refund policy, eligibility and provider contracts.
- Production checkout/publisher approval gate is CLOSED by default and can only be opened for verified product + supplier + payment provider categories by authorized staff; mocks are never production equivalents.
- Customer-facing notices, evidence/retention periods and manual review remain review-required until local compliance approval. Security defaults: auth cookie protections, staff 2FA, RBAC, TLS, audit logging, least privilege and encrypted backups.

## Execution
- Start after a Git baseline commit. Execute one BIXY prompt from the manifest at a time, no slices.
- Read protected source files; don't modify them through Claude Code during execution. Status and traceability are updated when verified.
- Use one reviewer pass for significant payments, security and KYC changes. Run focused then broader test suites.
- No self-made looping tool gates, signing mechanisms, Stop hooks or automatic agent retry orchestration.
