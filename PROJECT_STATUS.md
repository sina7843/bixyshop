# BixyShop staged implementation status

- [x] BIXY-01 (accepted 2026-12-15 on the owner's instruction; see `IMPLEMENTATION_STATUS.md`)
- [x] BIXY-02 (accepted 2026-12-15 with mocks after the review fixes; merged into `main`; no real supplier/publisher/PSP approval exists; see `IMPLEMENTATION_STATUS.md`)
- [x] BIXY-03 (accepted 2026-12-15 with mocks after the review fixes; merged into `main`; no live rate feed, no supplier/PSP approval, quotes are not real-money evidence; see `IMPLEMENTATION_STATUS.md`)
- [x] BIXY-04 (accepted 2026-12-15 with mocks after the review fixes; merged into `main`; no KYC vendor, legal or retention approval, blocked for production identity checks; see `IMPLEMENTATION_STATUS.md`)
- [x] BIXY-05 (accepted 2026-12-17 with mocks after the review fixes; merged into `main`; no PSP, supplier/publisher or legal refund approval exists, blocked for real-money transactions; see `IMPLEMENTATION_STATUS.md`)
- [x] BIXY-06 (accepted 2026-12-17 with mocks after the review fixes; merged into `main`; no chat vendor pilot, email provider or approved SLA, blocked for production support; see `IMPLEMENTATION_STATUS.md`)
- [ ] BIXY-07 (not started)

## Current work
- Active item: `BIXY-07` (not started).
- Last completed item: `BIXY-06` (BixyShop-owned support tickets with SLA, reopen and scoped desk for support agents, Chatwoot adapter path with a mock provider, guest contact tickets with SMS replies, one-per-event staff alerts; merged 2026-12-17; contracts in `docs/bixy-06-contracts.md`). Before it: `BIXY-05` (cart, orders, mock payment provider with verified-only PAID, code delivery shown once, shared fulfilment queue, refunds to the wallet with separation of duties; merged 2026-12-17). Before it: `BIXY-04` (KYC policy engine with versioned AND/OR rules and simulator, checkout gate, mock verification provider with signed callback, reviewer queue and appeal; merged 2026-12-15). Before it: `BIXY-03` (pricing engine, named USD→IRR rate versions with second approval, BULK_COST on actual paid cost, signed quotes; merged 2026-12-15). Before it: `BIXY-02` (catalog, suppliers, compliance gate, inventory, store browsing; merged 2026-12-15) and `BIXY-01` (foundation, customer OTP sign-in with mock SMS, staff RBAC + TOTP MFA, compose stack, E2E smoke; review fixes 2026-11-30 and QA fix pack 2026-12-12 merged into `main` as b78e63a).
- Side work (owner request, 2026-11-23): design handoff UI layer in `apps/web`, fixture-driven. It completes no BIXY stage; the backend parts the QA fix pack found are written into `docs/stage-notes/BIXY-02.md` … `BIXY-07.md`.
- Blockers: PRD-01 (the client-voice overrides need a human edit of `Requirements.md` and `IMPLEMENTATION_DECISIONS.md`, table in `docs/stage-notes/README.md`); legal/commercial integration approvals are required before live sales, not before mock development.
