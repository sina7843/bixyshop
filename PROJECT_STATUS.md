# BixyShop staged implementation status

- [x] BIXY-01 (accepted 2026-12-15 on the owner's instruction; see `IMPLEMENTATION_STATUS.md`)
- [x] BIXY-02 (accepted 2026-12-15 with mocks after the review fixes; merged into `main`; no real supplier/publisher/PSP approval exists; see `IMPLEMENTATION_STATUS.md`)
- [ ] BIXY-03 (implemented on `stage/bixy-03` 2026-12-15 with mocks, checks recorded in `IMPLEMENTATION_STATUS.md`; awaiting review and acceptance)
- [ ] BIXY-04 (not started; UI with sample data only)
- [ ] BIXY-05 (not started; UI with sample data only)
- [ ] BIXY-06 (not started; UI with sample data only)
- [ ] BIXY-07 (not started)

## Current work
- Active item: `BIXY-03` (pricing engine, rate versions, quotes; implemented on `stage/bixy-03`, not merged, awaiting review).
- Last completed item: `BIXY-02` (catalog, suppliers, compliance gate, inventory, store browsing; merged 2026-12-15). Before it: `BIXY-01` (foundation, customer OTP sign-in with mock SMS, staff RBAC + TOTP MFA, compose stack, E2E smoke; review fixes 2026-11-30 and QA fix pack 2026-12-12 merged into `main` as b78e63a).
- Side work (owner request, 2026-11-23): design handoff UI layer in `apps/web`, fixture-driven. It completes no BIXY stage; the backend parts the QA fix pack found are written into `docs/stage-notes/BIXY-02.md` … `BIXY-07.md`.
- Blockers: PRD-01 (the client-voice overrides need a human edit of `Requirements.md` and `IMPLEMENTATION_DECISIONS.md`, table in `docs/stage-notes/README.md`); legal/commercial integration approvals are required before live sales, not before mock development.
