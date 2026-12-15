# BixyShop staged implementation status

- [x] BIXY-01 (accepted 2026-12-15 on the owner's instruction; see `IMPLEMENTATION_STATUS.md`)
- [ ] BIXY-02 (implemented on branch `stage/bixy-02` 2026-12-15, all ACCEPT WHEN checks pass; awaiting review, merge and owner acceptance; see `IMPLEMENTATION_STATUS.md`)
- [ ] BIXY-03 (not started; UI with sample data only)
- [ ] BIXY-04 (not started; UI with sample data only)
- [ ] BIXY-05 (not started; UI with sample data only)
- [ ] BIXY-06 (not started; UI with sample data only)
- [ ] BIXY-07 (not started)

## Current work
- Active item: `BIXY-02` (implementation done on `stage/bixy-02`, not merged). Next eligible stage after acceptance: `BIXY-03`.
- Last completed item: `BIXY-01` (foundation, customer OTP sign-in with mock SMS, staff RBAC + TOTP MFA, compose stack, E2E smoke; review fixes 2026-11-30 and QA fix pack 2026-12-12 merged into `main` as b78e63a).
- Side work (owner request, 2026-11-23): design handoff UI layer in `apps/web`, fixture-driven. It completes no BIXY stage; the backend parts the QA fix pack found are written into `docs/stage-notes/BIXY-02.md` … `BIXY-07.md`.
- Blockers: PRD-01 (the client-voice overrides need a human edit of `Requirements.md` and `IMPLEMENTATION_DECISIONS.md`, table in `docs/stage-notes/README.md`); legal/commercial integration approvals are required before live sales, not before mock development.
