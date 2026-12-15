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

- `StaffPage:فرستادن دعوت` (F-UI-01 invite form)
- `StaffPage:ساخت نقش` (F-UI-01 new-role form)
- `StaffPage:changeRole` (F-UI-01 «تغییر نقش» form and the desktop role Select)
- `StaffPage:غیرفعال کردن` (F-UI-01, after its ConfirmDialog)
- `StaffPage:بازنشانی ورود دومرحله‌ای` (F-UI-01, after its ConfirmDialog)
- `StaffPage:changePerm`
- `StaffPage:save`
- `ModulesPage:save`
- `NoAccessView:requestAccess`
- `CustomersPage:blockAccount`
- `AdminLayout:جست‌وجو`
- `AdminLayout:اعلان‌ها`
- `QueuePage:اعلان‌ها`

## Staff forms (F-UI-01, UI built in the QA fix pack phase F)

`/admin/settings/staff`, review with `?fixture=design&open=invite | role | actions`.

- **Invite** («دعوت همکار»): «شماره موبایل» (normalise like the login, `normalizeIranMobile`), «نام» (`displayNameSchema`,
  F-13), «نقش» and a permission Checkbox list of the §9 keys (pre-filled from the role's column, editable per person).
  `POST /api/admin/staff/invitations` { phone, name, role, permissions } needs `settings`; audited
  (`admin.staff.invite`); an existing customer phone becomes staff only after the invitee signs in with OTP and enrols
  TOTP (F-02 enrollment code). Refuse a phone that is already staff.
- **New role** («نقش جدید»): «نام نقش» + the permission list; `POST /api/admin/roles`. Today roles are the fixed
  `ROLE_PERMISSIONS` of `packages/shared/src/rbac.ts`, so custom roles need a roles table and a migration of the
  role checks (decide first whether custom roles are wanted at launch; the UI only shows the form).
- **Staff actions** («اقدام‌های همکار، {نام}»): «تغییر نقش» (`PATCH /api/admin/staff/:id` { role }), «غیرفعال کردن»
  and «بازنشانی ورود دومرحله‌ای», both through ConfirmDialog. They must do what the F-17 CLI commands do
  (`admin:block`, `admin:reset-mfa`: audit + `revokeAllUserSessions`, reset prints a new enrollment code to the
  admin, never by SMS). Refuse acting on yourself and on the last `super_admin`.
