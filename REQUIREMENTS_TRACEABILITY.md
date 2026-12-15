# BixyShop requirements traceability

PRD §13 contains the fourteen MVP acceptance criteria. `prompts/requirements-traceability.json` lists their primary owners; use this table to record actual implementation evidence.

| PRD acceptance | Prompt(s) | Implementation paths | Test evidence | Status |
| --- | --- | --- | --- | --- |
| AC-01 Exchange rate | BIXY-03 | Not implemented: `apps/api/src/modules/pricing` is an empty stage boundary. UI only: admin rates screen with sample data (`apps/web`, V-01) | none | not started (UI fixtures only) |
| AC-02 Bulk discount | BIXY-03 | Pricing mode not implemented (`BULK_COST` deferred by the client voice brief, `DECISIONS.md` 2026-12-13; PRD-01 open). BIXY-02 foundation: `supplier_batches` record actual amount paid, fees and units per currency and report the actual unit cost (`apps/api/src/modules/catalog/inventory.ts` `batchDto`) | `catalog.test.ts` («$80 for 100 units → 0.80 USD», IRR cost not × USD rate) | foundation only |
| AC-03 Formula controls | BIXY-03 | Not implemented | none | not started |
| AC-04 KYC by total | BIXY-04 | Not implemented: `apps/api/src/modules/kyc` is empty. UI only: admin limits/levels and checkout verify screens with sample data (V-02, V-03) | none | not started (UI fixtures only) |
| AC-05 KYC by item | BIXY-04 | Not implemented | none | not started |
| AC-06 KYC by combination | BIXY-04 | Not implemented | none | not started |
| AC-07 KYC failure | BIXY-04 | Not implemented | none | not started |
| AC-08 No duplicate charge/order | BIXY-05 | Not implemented: `apps/api/src/modules/payments` and `orders` are empty | none | not started |
| AC-09 Support | BIXY-06 | Not implemented: `apps/api/src/modules/support` is empty. UI only: account support and chat screens with sample data (V-05) | none | not started (UI fixtures only) |
| AC-10 Notifications | BIXY-06 | Not implemented | none | not started |
| AC-11 Fulfillment | BIXY-05 | Not implemented: `apps/api/src/modules/fulfillment` is empty. BIXY-02 foundation: encrypted code vault, atomic stock holds (`holdStock` / `releaseHold`) that never oversell | `catalog.test.ts` (20 concurrent holds on 5 units → 5; void vs hold race; codes never returned or logged) | foundation only |
| AC-12 Iranian usability | BIXY-01, BIXY-07 | BIXY-01 part: Persian RTL shell (`apps/web/index.html` `lang=fa dir=rtl`), SMS OTP sign-in with a mock SMS provider (`apps/api/src/modules/auth`, `apps/api/src/core/sms.ts`), toman labels with Persian digits (`apps/web/src/lib/format.ts` `formatToman`) | `apps/api/src/modules/auth/auth.test.ts` (38 tests), `apps/web/src/lib/lib.test.ts` (formatToman), `e2e/smoke.spec.ts` (`html[dir=rtl][lang=fa]`, OTP sign-in, axe), `npm run qa:design` | partial: mock SMS only; no real-device testing; BIXY-07 part not started |
| AC-13 Audit | BIXY-07 | BIXY-01 part: append-only `audit_events` (`apps/api/src/core/audit.ts`, TRUNCATE refused, F-07) for sign-in, logout, profile, provisioning, role change, MFA and rate-limit events. KYC policy, FX rate, checkout, payment and delivery events do not exist yet | `apps/api/test/core.test.ts`, `apps/api/test/staff-security.test.ts` | partial (BIXY-01 events only) |
| AC-14 Product compliance gate | BIXY-02, BIXY-07 | BIXY-02 part (branch `stage/bixy-02`): `publisher_policy_reviews` with evidence, publisher terms, supply path, supplier provenance, PSP acceptance, regions/platforms, method and next review date; approval by a second person with `settings`; listing refused (`APPROVAL_REQUIRED`) and store visibility computed per read (`apps/api/src/modules/catalog/gate.ts`, `index.ts`); demo items never purchasable; production sale closed without `PRODUCTION_CHECKOUT_ENABLED` | `apps/api/src/modules/catalog/catalog.test.ts` (listing gate, bypasses, demo, checkout closed, permissions), `e2e/smoke.spec.ts` (staff creates game + package, listing refused, store shows nothing) | BIXY-02 part implemented, awaiting acceptance; BIXY-07 release checks not started |
