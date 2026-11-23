# BixyShop implementation status
- Foundation: BIXY-01 not started as a stage (no API, database, auth, RBAC or Docker Compose yet)
- Current prompt: BIXY-01
- Verified checkpoint: none (no BIXY stage accepted)
- Source requirements: Requirements.md (PRD v0.2)
- External-provider approvals: pending; no live provider integration is authorized

## Design handoff UI layer (owner request, 2026-11-23): in progress, not a BIXY stage
- Where: `apps/web` (Vue 3, Vite, TypeScript, Vue Router). 53 design-system components ported from the handoff's React reference, three layouts (store, customer panel, admin), 36 page files covering the 41 designed screens, a design fixture per screen, the component gallery. See `apps/web/README.md`.
- Scope: UI and sample data only. No API calls, authentication, payment, verification, pricing or fulfilment logic. Nothing here is evidence for a PRD §13 acceptance criterion.
- Checks run on 2026-11-23:
  - `vue-tsc --noEmit`: 0 errors.
  - `vite build`: succeeds; the production bundle contains no fixture data and no gallery route.
  - Design QA (the handoff's kit in the Playwright 1.56.0 Linux image, full Chromium): 254 of 255 variants pass; components 106/106, pages 148/149.
  - Starter guardrail tests 7/7 pass; `tools/validate-package.mjs` passes.
- Failing variant: `s3-checkout-verify-account-cap--mobile-light` (1.02%, limit 1%). Its reference is a 1750px board on a 1800px canvas, so the reference's tab bar sits 38px higher than in a full-height browser shell; content rows align exactly. Needs a designer waiver or a regenerated reference (neither is ours to change).
- Fix wave (2026-11-23): colleague-panel sidebar for colleagues and the queue board; customers pages now need the `edit` permission (least privilege, matches the no-access board); page text uses `--font-sans` (Ravi) like every board root while DS components keep "Bixy Num"; scoped-CSS leaks into DS chip roots removed (cart, contact, order detail, queue, limits); Select `ariaLabel`, exported DS item types, `ticketStatus` export, ChatComposer no longer clears before the parent accepts; 44px coarse-pointer hit areas for header logo, footer links, breadcrumb, segmented control and small Select (`src/styles/ds-touch.css`).
- A QA pass tolerates 1% pixel difference. Passing screens have not all been compared by eye, and small real differences are known to remain under that tolerance.
- Not done: the handoff's manual checklist (`qa/checklist.csv`: hover and focus states, keyboard path, empty, loading and error states, the eight acceptance scenarios), real-device checks, the mobile menu and search, the games directory page, legal pages. Page agents reported 58 component or layout issues (the main ones are fixed) and 160 open behaviour questions; the questions are not triaged yet. The fonts-ready re-scroll of the pill tabs lives in AccountLayout and belongs in ds/Tabs.vue.
