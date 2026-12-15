# BixyShop staged implementation status

- [ ] BIXY-01 (built and in acceptance, not accepted yet; see `IMPLEMENTATION_STATUS.md`)
- [ ] BIXY-02 (not started; UI with sample data only)
- [ ] BIXY-03 (not started; UI with sample data only)
- [ ] BIXY-04 (not started; UI with sample data only)
- [ ] BIXY-05 (not started; UI with sample data only)
- [ ] BIXY-06 (not started; UI with sample data only)
- [ ] BIXY-07 (not started)

## Current work
- Active item: `BIXY-01`. Built: foundation, customer OTP sign-in (mock SMS), staff RBAC + TOTP MFA, compose stack, E2E smoke. Review fixes (2026-11-30) and the QA fix pack 2026-12-12 (branch `fix/qa-2026-12-12`, status in `docs/qa-2026-12-12-status.md`) are done; owner acceptance is pending.
- Last completed item: none (no BIXY stage accepted).
- Side work (owner request, 2026-11-23): design handoff UI layer in `apps/web`, fixture-driven. It completes no BIXY stage; the backend parts the QA fix pack found are written into `docs/stage-notes/BIXY-02.md` … `BIXY-07.md`.
- Blockers: PRD-01 (the client-voice overrides need a human edit of `Requirements.md` and `IMPLEMENTATION_DECISIONS.md`, table in `docs/stage-notes/README.md`); legal/commercial integration approvals are required before live sales, not before mock development.
