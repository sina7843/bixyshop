# Deploying BixyShop on Coolify

This deploys a **staging** environment: real HTTPS, secure cookies and generated secrets, but the
mock SMS provider and every `LIVE_*` gate closed. It cannot take payments or send real SMS. A
production deployment needs an approved SMS provider first (the API refuses `APP_ENV=production`
with the mock).

## What runs

| Service | Image | Notes |
|---|---|---|
| `db` | postgres:16-alpine | Persistent volume `bixyshop-db`. Not reachable from outside. |
| `migrate` | built from `apps/api/Dockerfile` | One-shot: applies migrations on every deploy, then exits. Excluded from health checks. |
| `api` | built from `apps/api/Dockerfile` | Fastify on 4100, internal only. Health check `/api/health/live`. |
| `web` | built from `apps/web/Dockerfile` | nginx on 8080: the web app plus `/api` proxy. The only service with a domain. |

## 1. Create the resource

1. Coolify → **Projects** → your project → **New Resource** → **Private Repository (with GitHub App)**,
   or **Public/Private Repository (deploy key)**. Repository `sina7843/bixyshop`.
2. Branch: the branch you want deployed (`main` once the work is merged).
3. **Build Pack: Docker Compose**.
4. **Base Directory: `/`**, **Docker Compose Location: `/docker-compose.coolify.yaml`**.
5. Save. Coolify parses the file and lists the four services.

## 2. Domain

Open the **web** service → **Domains** → set your domain with `https://` and port 8080, for example
`https://staging.bixyshop.ir:8080` (Coolify routes the domain to the container port; the public URL
stays `https://staging.bixyshop.ir`). Leave `db`, `migrate` and `api` without domains.

## 3. Environment variables

Coolify generates and keeps these automatically (no action needed):
`SERVICE_PASSWORD_POSTGRES`, `SERVICE_PASSWORD_64_SESSION`, `SERVICE_PASSWORD_64_OTPPEPPER`,
`SERVICE_PASSWORD_INBOXPIN`, `SERVICE_PASSWORD_APPDB`, `SERVICE_URL_WEB`.
`SERVICE_PASSWORD_APPDB` is the password of the non-owner database role `bixy_app` that the api connects as
(F-07); `migrate` runs as the owner and sets it. The api cannot `TRUNCATE`, change the schema, or update or
delete `audit_events`.

You must set (Environment Variables tab):

| Variable | Value |
|---|---|
| `MFA_ENCRYPTION_KEY` | 32 random bytes, base64. Generate locally: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`. Mark it as a secret. **Never change it** after staff enrolled TOTP. |

Optional:

| Variable | Default | Meaning |
|---|---|---|
| `PUBLIC_ORIGIN` | `SERVICE_URL_WEB` | Exact https origin of the site (no path; a trailing slash is folded away). Comma-separate several origins, e.g. the generated URL and the custom domain. Set it if the generated URL is not the domain users open. |
| `WEB_BUILD_MODE` | `production` | `staging` keeps the design's sample data on screens whose API is not built yet (amounts are labelled sample). `production` compiles all sample data out. |
| `DEV_INBOX_ENABLED` | `true` | With mock SMS this is the only way to read one-time codes. Requires header `x-mock-inbox-pin: <SERVICE_PASSWORD_INBOXPIN>`. |
| `DEV_INBOX_ALLOW_STAFF` | `false` | `false`: the dev inbox refuses phones with a staff role (403), so a PIN holder can't sign in as staff. Set `true` only while you sign in as staff yourself, then back to `false`. |
| `LOG_LEVEL` | `info` | |
| `OTP_LENGTH`, `OTP_TTL_SECONDS`, `OTP_RESEND_SECONDS` | 6, 120, 60 | |

Do not set `LIVE_*` or `PRODUCTION_CHECKOUT_ENABLED`: they are fixed to `false` in the compose file,
and the API refuses to start in staging if any is true.

## 4. Deploy

Press **Deploy**. Order: `db` healthy → `migrate` runs and exits 0 → `api` healthy → `web` healthy.
Check `https://<domain>/api/health` → `{"status":"ok","db":"ok",...}`.

## 5. First admin

Coolify → `api` service → **Terminal** (or **Execute Command**):

```
npm run admin:provision -- --phone 09xxxxxxxxx --name "نام مدیر"
```

Then sign in on the site with that number. With mock SMS, read the code from the dev inbox (staff phones need
`DEV_INBOX_ALLOW_STAFF=true` for the time of the sign-in):

```
curl -H "x-mock-inbox-pin: <SERVICE_PASSWORD_INBOXPIN>" "https://<domain>/api/dev/sms-inbox?phone=09xxxxxxxxx"
```

The command prints a one-time **enrollment code** (valid 24 h, single use). On first staff sign-in the
site asks you to enroll an authenticator app (TOTP) and to type that code in «کد فعال‌سازی»; TOTP is
required for every admin session. A second super admin needs `--additional`. Lost or expired code: run the
same command again (it issues a new code while the admin has not enrolled).

**Enroll TOTP right after provisioning.** While the dev inbox is on, anyone holding the inbox pin can
read any phone's sign-in code. The enrollment code stops them from binding their own authenticator to a
fresh admin, but still provision, sign in and confirm the authenticator in one sitting, hand the code over
privately, and keep `SERVICE_PASSWORD_INBOXPIN` private. Wrong pins are audited (`dev_inbox.pin.failure`) and limited to 10
per IP per hour.

## 6. Backups

Enable **Scheduled Backups** on the `db` service (Coolify → service → Backups) with an S3 target.
Test a restore before relying on it (PRD §12).

## Notes

- Client IP (F-15): nginx takes the client address from `X-Forwarded-For` only when the peer is in
  `REAL_IP_FROM` (default `10.0.1.0/24`, Coolify's default `coolify` proxy network). Check your server's subnet with
  `docker network inspect coolify --format '{{(index .IPAM.Config 0).Subnet}}'` and set `REAL_IP_FROM` to it if it
  differs; otherwise every visitor shows up as the proxy and shares one set of per-IP limits.
- Networks: the api joins only the internal networks `app` (with `web`) and `data` (with `db`, `migrate`). Not yet
  tried on a Coolify server: if Coolify cannot route after a deploy, check that `web` is still attached to the
  resource network.
- HSTS: enable it in Coolify's proxy settings once the domain is final.
- Updates: every deploy rebuilds images and runs `migrate`; migrations are forward-only SQL in
  `apps/api/drizzle/`.
- The repo's `compose.yaml` is for local use (publishes the web port on 127.0.0.1); Coolify uses
  `docker-compose.coolify.yaml` only.

## Checked locally (2026-11-29)

The Coolify file (with the Coolify-only `exclude_from_hc` key removed and a local port added) was
built and started with generated values: all services healthy, migrations applied, `/api/health` ok,
OTP sign-in with a Persian-digit phone through nginx (Secure + HttpOnly cookies), resend throttle 429,
dev inbox 404 with a wrong pin, `/api/admin/me` 401 anonymously, admin provisioning inside the `api`
container. Not checked: an actual Coolify server and its magic variables (`SERVICE_URL_WEB`,
`SERVICE_PASSWORD_*`); if `PUBLIC_ORIGIN` comes out empty, set it by hand.
