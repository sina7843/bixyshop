---
description: Set up the BixyShop design foundation (tokens, fonts, RTL, themes, DS components, fixtures, component gallery)
---
Set up the design foundation of BixyShop in this repo. Read `bixy-design/CLAUDE.md` first and follow its rules.

1. Detect the app stack (framework, styling, router). Do not change the stack.
2. Tokens: import `bixy-design/design-system/tokens/tokens.css` globally (or translate `tokens.json` into the stack's theme system with identical names and values). Light on `:root`, dark on `[data-theme="dark"]`.
3. Fonts: serve `bixy-design/design-system/fonts/*.woff2` with the `@font-face` rules from `bixy-design/design-system/tokens/fonts.css`; body font stack from `tokens.json` → `type.families.sans`.
4. Base document: `<html lang="fa" dir="rtl" data-theme="light">`, body on `--bg`, colour `--fg`, a theme toggle that only flips `data-theme` (remember the choice; default follows `prefers-color-scheme`).
5. Components: implement every component listed in `bixy-design/design-system/components.json` with the props of `index.d.ts`. Use `bundle.js`/`bundle.css` as the reference implementation (same class names `bx-*` keep QA selectors working). Read each component's `README.md`.
6. Component gallery: route `/__design/components/:name` (dev and staging only) that renders the content of `bixy-design/design-system/components/<Name>/preview.html` with the app's components, on a 900px wide canvas (viewport 900x600, page grows with content), honouring `?theme=`.
7. Design fixtures: a single fixtures module that, when `?fixture=design` is present (dev and staging only), feeds every screen the exact sample data from `bixy-design/pages/source/**` and a signed-in sample user (admin for `/admin`, a limited colleague for the no-access screen).
8. QA kit: `npm --prefix bixy-design/qa install`, `npx --prefix bixy-design/qa playwright install chromium`, set `baseUrl` and the theme strategy in `bixy-design/qa/config.json`, run `npm --prefix bixy-design/qa run routes` and fix `routes.json` for this router.
9. Verify: start the dev server and run `npm --prefix bixy-design/qa run qa:components`. Fix every failing component (tokens, fonts, sizes, a11y) and re-run until all components pass. Report the result with the numbers from `bixy-design/qa/report/summary.md`.
