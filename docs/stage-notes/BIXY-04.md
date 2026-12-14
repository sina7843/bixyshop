# BIXY-04 stage notes (from the QA fix pack 2026-12-12)

KYC and risk work that the fix pack found but did not build, so BIXY-04 picks it up.

## Buttons not connected yet (S-09)

These buttons show the Toast «این بخش هنوز به سرور وصل نشده است.» (`notConnected(id)` in `apps/web/src/lib/toast.ts`)
until this stage wires their API (or phase F of the fix pack opens a form for them). Ids are `Page:action`:

- `VerificationPage:submit (account)`
- `VerificationPage:approve`
- `VerificationPage:revise`
- `VerificationPage:reject`
- `CustomersPage:changeLevel`
- `LimitsLevelsPage:save`
- `LimitsLevelsPage:افزودن سطح`
- `LimitsLevelsPage:افزودن مدرک یا فیلد`
- `LegacyImportPage:runImport`
- `LegacyImportPage:downloadReport`
- `LegacyImportPage:pickFile`
