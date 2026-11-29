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
- [ ] ★ Wallet in the MVP; minimum top-up is an admin setting; "no withdrawal" and "refund to wallet only" stay review-required until legal sign-off
- [ ] Wallet, but refunds go back to the gateway by default
- [ ] No wallet in the MVP

**10. Customer list access in admin** (interim build: the customers pages need the `edit` permission)
- [ ] ★ Dedicated «مشتریان» permission; phone masked for everyone else; national ID and documents need the verification permission
- [ ] `view` opens the page with the full phone
- [ ] `view` opens it with the phone always masked

**11. Blog category tabs (boards draw them; P06 says no new filters without a decision)**
- [ ] ★ Keep, categories managed in admin
- [ ] Remove for the MVP
- [ ] Only «همه» until there are enough articles

**12. Fully refunded orders in the customer's order tabs**
- [ ] ★ Under «انجام‌شده» with a refund chip
- [ ] Separate «برگشت‌خورده» tab
- [ ] Stay under «در حال انجام» until support closes them

**13. Saved game IDs in the customer profile**
- [ ] ★ Keep; customer saves IDs explicitly, used to prefill package forms; never auto-filled from orders
- [ ] Keep, auto-filled from past orders
- [ ] Remove from the MVP

**14. Failing design variant `s3-checkout-verify-account-cap--mobile-light` (1.02%, reference canvas taller than the board)**
- [ ] ★ Designer waives it in `qa/waivers.json` (designer's name in `approvedBy`)
- [ ] Designer re-exports the reference at 390×1762

| Date | Decision | Approved by | Why / trade-off | Affected BIXY stages |
| --- | --- | --- | --- | --- |
| 2026-11-29 | Add `NODE_ENV=staging` for hosted pre-launch deployments (Coolify): production hardening (https origin, secure cookies, non-placeholder secrets) but mock SMS and the pin-protected dev inbox allowed; every `LIVE_*` gate and `PRODUCTION_CHECKOUT_ENABLED` refused | Owner asked for a Coolify deployment; mode chosen by engineering | Lets the stack run on a public URL before an SMS vendor is approved, without weakening production rules | BIXY-01, BIXY-07 |
| 2026-11-29 | Coolify deploys `docker-compose.coolify.yaml` (no host ports, generated `SERVICE_PASSWORD_*` secrets, one-shot migrate excluded from health checks); nginx trusts `X-Forwarded-For` from private-network peers only | Engineering | Per-IP limits must see the visitor, not the proxy; the local `compose.yaml` stays separate | BIXY-01, BIXY-07 |
