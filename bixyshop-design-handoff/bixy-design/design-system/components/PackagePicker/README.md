# PackagePicker

Package selection on the game page (P02): a **compact list**, not a dropdown and not cards. Picking a package opens only that package's form, under the list.

- **Layout:** always `list` on the game page, on mobile and desktop. In the voice brief of 2026-10-17 the client asked for packages that don't look like cards. `tiles` stays only in the component gallery; pages don't use it.
- **States:**
  - Selected: lilac, with a check mark.
  - Discounted: a pink label next to the package name, and the old price struck through.
  - Labels: the discount label (pink) and a note such as «ورود به اکانت» (blue) both sit under or next to the name, never next to the price.
  - Out of stock or invalid price: `disabled` with `disabledLabel`, and not selectable.
- **Package note (`note`):** short, two words at most, e.g. «ورود به اکانت». In the list layout it is a small label next to the name, so every row keeps the same height.
- **Package amount:** Latin digits inside `bdi`, because it is the in-game amount. The price uses Persian digits.
- **Price:** the sale price calculated from the package's USD price, its dollar rate and its profit, or the package's «ثابت» price. No rounding.
