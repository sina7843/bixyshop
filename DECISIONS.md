# BixyShop decision log

Record material project-specific decisions and approved/deferred/rejected recommendations from PRD Section 18 here. Do not present proposals as approved automatically.

| Date | Decision | Approved by | Why / trade-off | Affected BIXY stages |
| --- | --- | --- | --- | --- |
| 2026-11-23 | Start with Vue 3/Fastify/TypeScript and PostgreSQL/Drizzle; provider mocks only | Proposed engineering baseline, awaiting owner confirmation | Reuse template frontend/backend; transactional store workflow | BIXY-01–07 |
| 2026-11-23 | Implement the design handoff (`bixyshop-design-handoff/bixy-design`) as a fixture-driven Vue UI layer in `apps/web`, ahead of the BIXY-01 backend | Requested by the owner in the working session | Every approved screen exists in the approved stack. It is UI only: no API, auth, database or Compose yet, so BIXY-01 stays unchecked and no stage is marked complete | BIXY-01–07 |
| 2026-11-23 | Consume tokens, fonts, component CSS and images in place from the handoff through the `@design` alias instead of copying them | Engineering proposal, awaiting owner confirmation | The app cannot drift from the approved design. Cost: the handoff folder must stay in the repository and in the web build context | BIXY-01, BIXY-07 |
| 2026-11-23 | Port the handoff's React reference components to Vue 3 with the same `bx-*` DOM and classes; keep the handoff's `bundle.css` as the stylesheet | Engineering proposal, awaiting owner confirmation | Approved stack is Vue; identical DOM keeps the handoff's QA selectors and styles valid | BIXY-01–07 |
| 2026-11-23 | Do NOT run the handoff installer (`tools/install-claude.mjs`): it writes commands, an agent and a Stop-hook QA gate into `.claude/` and edits the root `CLAUDE.md` | Engineering (those paths are protected; `IMPLEMENTATION_DECISIONS.md` rules out Stop hooks and looping gates) | Design QA is run explicitly with `npm run qa:design`. The owner can install the helpers manually if wanted | — |
| 2026-11-23 | Design fixtures are on by default in dev and staging builds and compiled out of production builds | Engineering proposal, awaiting owner confirmation | There is no API yet, so sample data is the only data source. Each screen must be re-gated on `?fixture=design` when its real loading lands | BIXY-02–07 |
| 2026-11-23 | Design QA runs the handoff's kit in the Playwright 1.56.0 Linux image with the image's full Chromium (through the kit's `BIXY_CHROMIUM` hook); dev server on port 3100, QA `baseUrl` `http://host.docker.internal:3100` | Engineering | Measured: the full Chromium reproduces the reference text metrics, the headless shell does not (same screen 0.73% vs 1.51% pixel difference). Port 3000 was taken on the dev machine. No reference, threshold, rule or waiver was changed | — |
| 2026-11-23 | OPEN, not decided: where the design handoff and the PRD disagree or the handoff goes beyond the PRD. (1) Ticket attachments: PRD §8.1 allows screenshots, handoff says none. (2) Legal and policy pages: PRD §3.1 requires them, handoff says not confirmed and no footer links. (3) Verification model: PRD §5 is an L0–L3 rule engine, handoff shows two admin-defined levels with a per-purchase cap and an account cap. (4) Screens in the design that no BIXY prompt covers: wallet, blog, banners, discount codes, referral/loyalty modules, legacy profile import, colleague queue. (5) Games directory (`/games`) is linked from the header and tab bar but is not in the handoff | Needs the product owner | PRD wins on behaviour (document priority). The screens are built as drawn, with sample data only; none of this behaviour is implemented | BIXY-02–07 |

## Owner checklist: mark one option per item

Mark with `[x]`. ★ = recommended. Until an item is marked, work proceeds on the ★ option where a stage needs it, and that is recorded in the stage report. Detail and the 65 sorted behaviour questions: `docs/behaviour-questions.md` (section C holds the remaining product questions).

**1. Engineering baseline (Vue 3 / Fastify / TypeScript / PostgreSQL 16 + Drizzle, provider mocks only)**
- [ ] ★ Approve
- [ ] Change (say what)

**2. Design handoff consumed in place via the `@design` alias (handoff folder stays in the repo)**
- [ ] ★ Approve
- [ ] Copy tokens/fonts/CSS/images into `apps/web` and drop the alias

**3. Design fixtures on by default in dev/staging, compiled out of production**
- [ ] ★ Approve; each screen switches to `?fixture=design` only when its real data lands
- [ ] Require `?fixture=design` everywhere now (screens are empty until their API exists)

**4. Design-only screens not covered by any BIXY prompt (wallet, blog, banners, SMS texts, discounts, colleague queue, modules, legacy import)**
- [ ] ★ Accept into the MVP: blog/banners/texts → BIXY-02, discounts → BIXY-03, legacy import → BIXY-04, wallet/queue/SMS → BIXY-05, modules → BIXY-07
- [ ] Accept queue and discounts now; the rest stay fixture-only UI
- [ ] Defer all until after the MVP

**5. Verification model (PRD §5 L0–L3 rule engine vs handoff's two levels with per-purchase and account caps)**
- [ ] ★ Build the PRD engine, pre-configured as the handoff's two levels and both caps
- [ ] Handoff two-level caps only (fails BIXY-04 acceptance)

**6. Ticket attachments (PRD §8.1 allows screenshots; handoff: none)**
- [ ] ★ None, as the client decided; record the PRD deviation
- [ ] Allow screenshots (needs a design change)

**7. Legal and policy pages (PRD §3.1 requires them; handoff: not confirmed)**
- [ ] ★ Draft pages marked «پیش‌نویس، در انتظار تأیید», linked from login and checkout only; footer links after legal approval
- [ ] Draft pages, also linked from the footer
- [ ] No pages yet; remove the terms line from login

**8. Pricing model (PRD four modes with rounding increment vs handoff rate groups, never rounded)**
- [ ] ★ PRD engine; rate group = named versioned USD→IRR rate; percent + fixed profit = markup + fee; rounding increment fixed at 1 IRR (no rounding)
- [ ] Handoff model only (fails BIXY-03 acceptance 2 and 3)
- [ ] PRD model with a real rounding increment (contradicts "never round")

**9. Wallet and refunds**
- [x] ★ Wallet in the MVP; minimum top-up is an admin setting; "no withdrawal" and "refund to wallet only" stay review-required until legal sign-off
- [ ] Wallet, but refunds go back to the gateway by default
- [ ] No wallet in the MVP

**10. Customer list access in admin** (interim build: the customers pages need the `edit` permission)
- [ ] ★ Dedicated «مشتریان» permission; phone masked for everyone else; national ID and documents need the verification permission
- [ ] `view` opens the page with the full phone
- [ ] `view` opens it with the phone always masked

**11. Blog category tabs (boards draw them; P06 says no new filters without a decision)**
- [x] ★ Keep, categories managed in admin
- [ ] Remove for the MVP
- [ ] Only «همه» until there are enough articles

**12. Fully refunded orders in the customer's order tabs**
- [x] ★ Under «انجام‌شده» with a refund chip
- [ ] Separate «برگشت‌خورده» tab
- [ ] Stay under «در حال انجام» until support closes them

**13. Saved game IDs in the customer profile**
- [x] ★ Keep; customer saves IDs explicitly, used to prefill package forms; never auto-filled from orders
- [ ] Keep, auto-filled from past orders
- [ ] Remove from the MVP

**14. Failing design variant `s3-checkout-verify-account-cap--mobile-light` (1.02%, reference canvas taller than the board)**
- [ ] ★ Designer waives it in `qa/waivers.json` (designer's name in `approvedBy`)
- [x] Designer re-exports the reference at 390×1762

| Date | Decision | Approved by | Why / trade-off | Affected BIXY stages |
| --- | --- | --- | --- | --- |
| 2026-11-29 | Add `NODE_ENV=staging` for hosted pre-launch deployments (Coolify): production hardening (https origin, secure cookies, non-placeholder secrets) but mock SMS and the pin-protected dev inbox allowed; every `LIVE_*` gate and `PRODUCTION_CHECKOUT_ENABLED` refused | Owner asked for a Coolify deployment; mode chosen by engineering | Lets the stack run on a public URL before an SMS vendor is approved, without weakening production rules | BIXY-01, BIXY-07 |
| 2026-11-29 | Coolify deploys `docker-compose.coolify.yaml` (no host ports, generated `SERVICE_PASSWORD_*` secrets, one-shot migrate excluded from health checks); nginx trusts `X-Forwarded-For` from private-network peers only | Engineering | Per-IP limits must see the visitor, not the proxy; the local `compose.yaml` stays separate | BIXY-01, BIXY-07 |
| 2026-12-13 | Item 5 (verification): an admin rule «احراز برای همه‌ی خریدها» can require level 1 before any purchase (V-02); level 1 is checked automatically through a provider adapter, level 2 is manual staff review (V-03). No checklist box ticked: the rule-engine choice stays with engineering | client voice brief 2026-10-17, applied on the owner's instruction | Built as UI and fixtures only (QA fix pack phase V); the backend part is in `docs/stage-notes/BIXY-04.md`. Conflicts with `Requirements.md` stay open as PRD-01 | BIXY-04 |
| 2026-12-13 | Item 8 (pricing): named dollar rates; package price = package USD price × named dollar × (1 + profit %) + fixed profit, rounded to a whole toman and nothing else; `BULK_COST` comes later (V-01). No checklist box ticked: none matches this model exactly | client voice brief 2026-10-17, applied on the owner's instruction | Built as UI and fixtures only (admin rates and products); the engine is BIXY-03 work (`docs/stage-notes/BIXY-03.md`). Conflicts with PRD §6 stay open as PRD-01 | BIXY-03 |
| 2026-12-13 | Item 9 (wallet and refunds), ★ ticked: refunds go to the customer's wallet; a manual wallet adjustment is only for «مالی» staff, behind ConfirmDialog and audited | product owner, 2026-12-13 | Legal review still applies before launch (`IMPLEMENTATION_DECISIONS.md` line 25): "no withdrawal" and "refund to wallet only" stay review-required | BIXY-05, BIXY-06 |
| 2026-12-13 | Item 11 (blog category tabs), ★ ticked: keep them, categories managed in admin | product owner, 2026-12-13 | Matches the boards | BIXY-02 |
| 2026-12-13 | Item 12 (fully refunded orders), ★ ticked: listed under «انجام‌شده» with a refund chip | product owner, 2026-12-13 | No extra tab | BIXY-05 |
| 2026-12-13 | Item 13 (saved game IDs), ★ ticked: kept; the customer saves IDs explicitly, they prefill package forms and are never auto-filled from orders | product owner, 2026-12-13 | Avoids storing data the customer did not choose to keep | BIXY-02, BIXY-05 |
| 2026-12-13 | Item 14 (`s3-checkout-verify-account-cap--mobile-light`): «Designer re-exports the reference» ticked. Until then the variant is a listed QA delta (S-11), with no waiver and no layout change | product owner, 2026-12-13 | The reference PNG is taller than the board; the fix belongs to the designer's export | — |
| 2026-12-13 | V-04: the admin-defined order field type «رمز» (game password) exists in the UI only until PRD-01 is resolved; no password is collected or stored | client voice brief 2026-10-17, applied on the owner's instruction | `IMPLEMENTATION_DECISIONS.md` line 22 forbids storing game passwords; the tech lead must change it first | BIXY-02, BIXY-05 |
| 2026-12-13 | V-05: live chat is the main support channel, wired through the `SupportAdapter`; BixyShop-owned tickets stay | client voice brief 2026-10-17, applied on the owner's instruction | A live-chat provider outage must not block tickets (`IMPLEMENTATION_DECISIONS.md`) | BIXY-06 |
| 2026-12-13 | Images: the game image is the publisher's official store icon; all other art is BixyShop's own. Sample data only (F-IMG) | product owner, 2026-12-13 | Production use needs the owner's legal sign-off and a recorded artwork permission per game (`Requirements.md` line 68) | BIXY-02, BIXY-07 |
| 2026-12-15 | BIXY-02 scope: catalog, packages, order fields, suppliers, compliance reviews, batches, code vault, holds, public catalog and search, and the store/admin catalog screens on the API. Not built: blog, banners, texts, home picks, game page content/SEO editor, contact values, saved game IDs, image upload (stage notes map them to BIXY-02 only through DECISIONS item 4, still unticked; the prompt's ACCEPT WHEN does not need them). They keep their fixtures and show «این بخش هنوز آماده نیست» without them | Engineering, pending owner (item 4) | Smallest slice that meets the stage acceptance; owner can move them into BIXY-02 follow-up or later stages | BIXY-02, BIXY-07 |
| 2026-12-15 | Listing gate (PRD §13.14, §18.4): a package is sold only with a newest approved review that matches its method, region and platform, records evidence, publisher terms, supply path, supplier provenance and PSP acceptance, and whose next review date has not passed; the supplier must be active. Review submitters need `edit`; approve/reject needs `settings` and a different person (RBAC-01 separation of duties). The gate is evaluated on every read, so expiry, revocation, supplier suspension or a package edit closes sale at once. In `NODE_ENV=production` nothing is purchasable until `PRODUCTION_CHECKOUT_ENABLED` | Engineering (PRD rule, not an assumption) | `settings` is super_admin only today, so approvals need two staff, one of them super_admin; a dedicated compliance permission can replace it later | BIXY-02, BIXY-05, BIXY-07 |
| 2026-12-15 | Client voice vs PRD in BIXY-02 (PRD-01 open, protected documents win): (1) `BULK_COST` stays possible: batches store actual paid amount, fees and units per currency and report the actual unit cost (PRD §6.4, §7), the client's cheaper named dollar is BIXY-03; (2) named dollars and percent + fixed toman profit (V-01) are stored on the package as labelled fields (`dollar_name`, `profit_percent_bp`, `profit_fixed_irr`) without a formula, a «از دلار» package has no price until BIXY-03; (3) «ثابت» price is a whole toman (IRR multiple of 10), compatible with "no rounding"; (4) «رمز» field type: refused by the api (`FIELD_TYPE_BLOCKED`), nothing collected or stored (`IMPLEMENTATION_DECISIONS.md` line 22) | Engineering under CLAUDE.md document priority | Additive only; BIXY-03 decides the price modes with PRD-01 | BIXY-02, BIXY-03, BIXY-05 |
| 2026-12-15 | Code vault: codes AES-256-GCM encrypted (package id as AAD) with a key derived by HKDF from `MFA_ENCRYPTION_KEY`; a keyed hash detects duplicates; no API returns code contents and audit rows hold counts only | Engineering proposal | No new secret to deploy now. Before real codes are stocked: a dedicated `CODE_VAULT_KEY`, re-encryption, and key rotation (BIXY-05/07) | BIXY-02, BIXY-05, BIXY-07 |
| 2026-12-15 | Store pages stay client-rendered in BIXY-02, with per-page `<title>`, meta description and canonical URL (`apps/web/src/lib/seo.ts`). Prerendering or server rendering of published games, blog and articles for crawlers (stage note V-06) is proposed for BIXY-07 (release), as a build-time prerender of the published routes served by nginx | Engineering proposal, awaiting owner | Avoids a second rendering stack before the content API exists | BIXY-07 |
| 2026-12-15 | Demo catalog: `npm run db:seed:demo` adds four fictional games (`is_demo`, «(نمونه)» names, no publisher art, no supplier, no review); they are browse-only and never purchasable. Not run by migrations; E2E runs it | Engineering | Satisfies "fictional demo catalog items with no unapproved sales"; the handoff's real game names stay in design fixtures only | BIXY-02 |
| 2026-12-15 | BIXY-02 review fix: sellable stock and holds count only batches of the supplier named in the current approved review (`approvedSupplierOf` in `gate.ts`, used by `loadGateFacts` and `holdStock`). Batches from another supplier can still be recorded (cost history), are shown as «خارج از تأیید» and never make a package purchasable | Engineering (PRD §18.4 supplier provenance bound to the supply path) | Recording stays possible before approval; switching the approved supplier moves sellable stock with it | BIXY-02, BIXY-05 |
| 2026-12-15 | BIXY-02 review fix: one current approval per package. Approving a review locks the package and sets every older approved review of it to `revoked` with note `superseded by <id>` (audit `catalog.review.superseded`), so revoking the newest approval never revives older evidence; a new review must be approved instead | Engineering | Reuses the `revoked` status (no enum migration); the note and audit row tell supersede from a manual revoke | BIXY-02 |
| 2026-12-15 | Compliance evidence (`evidenceRef`, `publisherTermsRef`, `pspRef`) is free text (link or document number) checked only for presence; its verification is the second person's judgement (separation of duties) and is not automated | Engineering, pending owner/legal | A document store with verifiable attachments is not in scope; recorded as a release gate, not a mock-stage blocker | BIXY-02, BIXY-07 |
| 2026-12-15 | Gate before real code stock: no real redeemable codes may be loaded until a dedicated `CODE_VAULT_KEY` with key versioning and a re-encrypt tool exists (today HKDF from `MFA_ENCRYPTION_KEY`, see the code vault row above). Mock/test codes only until then | Engineering (release gate) | One root secret protects TOTP and codes; rotation without re-encryption would make the vault unreadable | BIXY-05, BIXY-07 |
| 2026-12-15 | BIXY-03 client voice vs PRD (PRD-01 open, so the protected documents win where they conflict): (1) several named USD→IRR rates («دلار عمومی», «دلار پابجی» …) are built as rate series, each labelled IRR per 1 USD; the PRD's single daily rate is one series; (2) `BULK_COST` is built (PRD §6.1 and the stage ACCEPT WHEN need it) although the client brief defers it; the client's cheaper named dollar works as well; (3) rounding: a per-rule increment (PRD §6.3) whose default is 10 IRR = a whole toman, half up, which is the client's «no other rounding»; `up` and larger steps are available; (4) profit per package as percent and/or fixed toman = `FX_BASED` markupBp + fixedFeeIrr; «ثابت» = `FIXED_IRR` | Engineering, pending owner and the PRD-01 edit | Additive and compatible; PRD-required behaviour stays available | BIXY-03 |
| 2026-12-15 | Rate service dollars (live feed, «۲۰ دقیقه بدون پاسخ» stop, D2) are not built: no feed is approved, so `method: service` is refused (`RATE_SERVICE_NOT_CONFIGURED`) and only manual dollars exist. Stale rate: a dollar is stale after `stale_after_hours` (24) without a published rate; the admin shows «به‌روز نشده»; sale of its packages pauses (`PRICE_PAUSED`) only when the dollar has `pause_when_stale` (default off: the client's manual dollars never stop sales; PRD §6.2 makes the pause optional) | Engineering (mocks only) | A live feed needs a provider decision and approval first | BIXY-03, BIXY-07 |
| 2026-12-15 | Rate workflow: preview → publish now, schedule (`effective_at`, in-process scheduler every 60 s with row locks) or, for a change ≥ the dollar's `approval_threshold_bp` (default 10%), second approval by another person with `rates`. Rate versions, rules, price history and quotes are immutable (DB trigger; only status columns move; no DELETE grant); rollback publishes a NEW version with the old value. The current rate is the latest published one. Repricing is synchronous inside the publish transaction and recorded as a publication (the job status); there is no price cache or search index to invalidate (the store reads prices per request) | Engineering (PRD §6.2, §6.5, §18.6 second approval for abnormal FX moves) | A queue only pays off with a much larger catalog | BIXY-03 |
| 2026-12-15 | Formula controls: divisor ≤ 0, zero/negative price, price above the max and currency/unit mismatch refuse to save a rule (`PRICING_INVALID`), so the old price stays; a margin below the rule's floor (default 0 = no negative margin) is refused (`MARGIN_FLOOR`) or saved as pending and goes live only after a second person with `settings` approves it (logged). A minimum price raises the price to it; a maximum blocks. When a rate publication pushes a package into an error, that package gets no price (not sellable) instead of keeping a stale one | Engineering (PRD §6.5, §13.3, RBAC-01) | Selling at an old price after a rate jump could sell below cost | BIXY-03 |
| 2026-12-15 | Who prices: `rates` (pricing manager) edits dollars, rates and pricing rules; the catalog package form (`edit`, client voice «ویرایش») still sets «ثابت» / «از دلار» price fields, which write a package rule through the same engine. `BULK_COST` uses the weighted actual cost of the approved supplier's batches that still hold units; a new batch or an approval change re-prices it. BIXY-05 must re-price `BULK_COST` packages when a batch runs out | Engineering | PRD §2 gives pricing to the pricing manager; the client gives package profit to «ویرایش». Both paths share the engine and floor checks | BIXY-03, BIXY-05 |
| 2026-12-15 | Checkout quote: HMAC-signed immutable snapshot of lines, unit prices, sku price, publication, rule and rate version references; currency IRR; fees and tax an explicit 0 (no policy approved); lifetime `QUOTE_TTL_SECONDS` (900 s); no stock hold at quote time (BIXY-05 holds at checkout); a requote with a different amount needs the customer's confirmation. BIXY-05 must use `loadValidQuote` unchanged | Engineering (PRD §3.3) | Not evidence of real-money readiness | BIXY-03, BIXY-05 |
| 2026-12-15 | Discounts (`/admin/discounts`, D12) are not built in BIXY-03: the stage notes map them here only through DECISIONS item 4 (unticked) and the ACCEPT WHEN does not need them; the screen stays «این بخش هنوز آماده نیست» without fixtures. PRD §18.1 (engine, simulation, rollback, quote snapshot) and §18.6 (audit, second approval, stale-rate pause) are built as the stage prompt proposes; the owner has not accepted them as product scope | Engineering, pending owner | Smallest slice that meets the stage acceptance | BIXY-03, later |
