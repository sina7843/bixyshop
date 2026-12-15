# BixyShop web (`apps/web`)

Vue 3 + Vite + TypeScript + Vue Router. Persian, RTL, light and dark. This app currently holds the
**UI layer of the approved design handoff** (`bixyshop-design-handoff/bixy-design`): the design system
ported to Vue and every designed screen, driven by design fixtures. There is **no API, auth or database
behind it yet** (BIXY-01 onwards); nothing here performs a real payment, verification or delivery.

## Run

```
npm install          # repo root (npm workspaces)
npm run dev          # http://localhost:5180
npm run typecheck    # vue-tsc
npm run build        # production build (fixtures and gallery compiled out)
```

## How it is put together

| Path | What |
|---|---|
| `src/ds/` | The 53 design-system components (Vue port of the handoff's React reference `bundle.js`, same `bx-*` DOM and classes). Styles come from the handoff's `bundle.css`, loaded in `main.ts`. |
| `src/layouts/` | Store, customer-panel and admin shells. Pages steer them with `useShell()` (`src/lib/shell.ts`). |
| `src/pages/` | One file per route (`src/router/index.ts`), named after the handoff's screens. |
| `src/fixtures/` | Design fixtures: the sample data of each design board, one file per screen id. Dev and staging only. |
| `src/design-gallery/` | Content of each component's `preview.html`, served at `/__design/components/:name` for design QA. |
| `src/lib/` | `format` (Persian digits, toman), `theme`, `viewport`, `assets` (the delivered images), `api` (fetch wrapper: cookies, CSRF header, error mapping), `session` (real session from `/api/auth/me`; sample people only with `?fixture=design`). |

Tokens, fonts, component CSS and images are **not copied**: the `@design` alias (`vite.config.ts`,
`tsconfig.json`) points at `bixyshop-design-handoff/bixy-design/design-system`.

## Design fixtures

`?fixture=design` renders a screen with the exact sample data of its design board. While no API exists,
fixtures are on by default in dev and staging builds. The other modes (dev and staging only; a production build is always `off`):

| Mode | Shows |
|---|---|
| `?fixture=design` | the board's sample data (the design QA contract) |
| `?fixture=off` | what production shows: real loaders only; a screen whose API is not built yet says «این بخش هنوز آماده نیست» (ST-01) |
| `?fixture=empty` | every screen in its empty state, with the list copy of ST-03 (e.g. `/account/orders?fixture=empty`) |
| `?fixture=error` | every screen in its error state «بارگذاری نشد»; «تلاش دوباره» then loads the sample data (e.g. `/account/orders?fixture=error`) |

Each screen gets its state from `useScreen()` in `src/fixtures/index.ts` (`loading` → skeleton, `ready`, `empty`, `error` after a failed
request or 15 s without an answer, `unavailable`) and draws the non-ready states with `src/components/PageState.vue`.
`docs/stage-notes/README.md` maps each screen to the stage that replaces `unavailable` with a real loader.
Sample *sessions* need `?fixture=design` (or `empty` / `error`) explicitly (otherwise `/account` and `/admin` require a real login through the API on :4100, proxied by Vite). `/admin/...?fixture=design&as=limited-staff` signs in as the sample colleague without permissions. A production build
(`npm run build`) contains neither fixtures nor the gallery.

## Design QA

The handoff's QA kit compares every screen and component with the approved references (pixels, tokens,
fonts, RTL, accessibility, copy rules). It runs in the Playwright 1.56.0 Linux image, because the
references were rendered by Linux Chromium. Needs Docker and the dev server:

```
npm --prefix bixyshop-design-handoff/bixy-design/qa install     # once
npm run qa:design                       # everything (255 variants)
npm run qa:design -- --components       # design-system gallery only
npm run qa:design -- --only s2-cart     # one screen
node scripts/design-qa-show.mjs bixyshop-design-handoff/bixy-design/qa/report s2-cart
```

Reports land in `bixyshop-design-handoff/bixy-design/qa/report/`. A pass is necessary, not sufficient:
the pixel check tolerates 1%, so sparse screens also need a look at `report/actual/` next to the reference.
References, thresholds and `waivers.json` are never edited to make a check pass.
