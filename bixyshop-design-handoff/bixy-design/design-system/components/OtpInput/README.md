# OtpInput

SMS code entry on the login page (P04): separate boxes, left to right.

- The login code has **6 digits** (decision of 2026-12-13). The component works by `length` and takes the length from the technical settings.
- `error` is for a wrong or expired code. Write the message under the boxes, with `Notice` or the field hint: «کد درست نیست. دوباره وارد کنید».
- The «ارسال دوباره» countdown and the «تغییر شماره» link are not part of the component. The login page puts them under the boxes, as on the login board.
