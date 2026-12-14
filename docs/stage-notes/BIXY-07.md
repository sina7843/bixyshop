# BIXY-07 stage notes (from the QA fix pack 2026-12-12)

Backend or launch work that the fix pack found but did not build, so BIXY-07 picks it up.

## Launch gates

- **CAPTCHA or proof-of-work before live SMS (F-06).** Before `LIVE_SMS_ENABLED` can be true, `POST /api/auth/otp/request`
  needs a human check (CAPTCHA or proof-of-work) in front of the send. BIXY-01 only has the mock SMS provider, so it
  relies on the per-IP (IPv6 /64), per-phone+requester, phone-only and global `SMS_HOURLY_BUDGET` limits, the 24 h
  phone lock after 15 wrong codes, and the nginx `limit_req` on `/api/auth/`. These are not enough against a
  distributed SMS-pumping attack on a paid provider.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `StaffPage:invite`
- `StaffPage:staffActions`
- `StaffPage:addRole`
- `StaffPage:changeRole`
- `StaffPage:changePerm`
- `StaffPage:save`
- `ModulesPage:save`
- `NoAccessView:requestAccess`
- `CustomersPage:blockAccount`
- `AdminLayout:جست‌وجو`
- `AdminLayout:اعلان‌ها`
- `QueuePage:اعلان‌ها`
