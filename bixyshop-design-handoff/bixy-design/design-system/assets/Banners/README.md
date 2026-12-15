# Banners

Hero banners and backgrounds. Text and logos are not in the images; the UI adds them. The subject always sits on the left, and the right side stays empty for the Persian text.

- `hero-topup-*`, `hero-giftcards-*` and `hero-offer-*`:
  - Desktop: 1920×640 (3:1).
  - Mobile, `-mobile-2x1`: 1200×600 (2:1). The mobile home hero uses this one.
  - The old `-mobile` (1080×1350, 4:5) is kept only for a full-screen hero or a story.
  - Each banner's `-dark` version is for the dark theme.
- `hero-<slug>-*` (2026-12-13): one campaign banner per game, with the same sizes and the same subject-on-the-left rule: desktop 1920×640, mobile `-mobile-2x1` 1200×600, and a `-dark` version of each.
  - The home carousel shows them after `topup`: `pubg-mobile`, `free-fire`, `call-of-duty-mobile`, `clash-royale`, `brawl-stars` and `steam`.
  - `google-play` is only a draft in the banners admin until Google Play is on the store.
- `game-placeholder.png`: the fallback background for a game that has no image yet (2.5:1).
- `style-reference.png`: the reference for the illustration style. The UI doesn't use it, except as an article placeholder.
