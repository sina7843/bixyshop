# Deploying BixyShop on Coolify

This deploys a **staging** environment: real HTTPS, secure cookies and generated secrets, but the
mock SMS provider and every `LIVE_*` gate closed. It cannot take payments or send real SMS. A
production deployment needs an approved SMS provider first (the API refuses `APP_ENV=production`
with the mock).

## What runs

| Service | Image | Notes |
|---|---|---|
| `db` | postgres:16-alpine | Persistent volumes `bixyshop-db` (data) and `bixyshop-backups` (dumps, §6). Not reachable from outside. |
| `migrate` | built from `apps/api/Dockerfile` | One-shot: applies migrations on every deploy, then exits. Excluded from health checks. |
| `api` | built from `apps/api/Dockerfile` | Fastify on 4100, internal only. Health check `/api/health/live`. |
| `web` | built from `apps/web/Dockerfile` | nginx on 8080: the web app plus `/api` proxy. The only service with a domain. |

## 0. Server

- A Linux server with Coolify installed (https://coolify.io/docs). The image build needs memory: 4 GB RAM, or 2 GB plus
  swap (estimate, not measured on a server).
- Ports 80 and 443 open to the internet; SSH restricted. This stack publishes no ports of its own.
- A DNS `A` record for the site's domain pointing at the server, set before the first deploy (Let's Encrypt needs it).
- The server must reach GitHub, Docker Hub (`node`, `postgres`, `nginxinc/nginx-unprivileged`) and registry.npmjs.org.
  If the host blocks one of them, set a registry mirror first: every deploy builds on the server.

## 1. Create the resource

1. Coolify → **Projects** → your project → **New Resource** → **Private Repository (with GitHub App)**,
   or **Public/Private Repository (deploy key)**. Repository `sina7843/bixyshop`.
2. Branch: `main`.
3. **Build Pack: Docker Compose** (newer versions: General → Build pipeline → Build strategy **Compose**).
4. **Base Directory: `/`**, **Docker Compose Location: `/docker-compose.coolify.yaml`**.
5. Save. Coolify parses the file and lists the four services.

## 2. Domain

Open the **web** service → **Domains** → set your domain with `https://` and port 8080, for example
`https://staging.bixyshop.ir:8080` (Coolify routes the domain to the container port; the public URL
stays `https://staging.bixyshop.ir`). Leave `db`, `migrate` and `api` without domains. Replace the generated `http://…sslip.io`
domain before the first deploy: the api refuses to start on an `http` origin.

Keep **Connect to predefined network** and **Raw** compose deployment off (Advanced → Docker compose).

## 3. Environment variables

Coolify generates and keeps these automatically (no action needed):
`SERVICE_PASSWORD_POSTGRES`, `SERVICE_PASSWORD_64_SESSION`, `SERVICE_PASSWORD_64_OTPPEPPER`,
`SERVICE_PASSWORD_INBOXPIN`, `SERVICE_PASSWORD_APPDB`, `SERVICE_REALBASE64_32_MFA`, `SERVICE_URL_WEB`.
`SERVICE_PASSWORD_APPDB` is the password of the non-owner database role `bixy_app` that the api connects as
(F-07); `migrate` runs as the owner and sets it. The api cannot `TRUNCATE`, change the schema, or update or
delete `audit_events`.

Copy `SERVICE_REALBASE64_32_MFA` to a password manager after the first deploy and **never change it**: staff TOTP secrets are
encrypted with it, and a database backup is of little use without it. Deleting the Coolify resource deletes it.

Set by hand (Environment Variables tab):

| Variable | Value |
|---|---|
| `PUBLIC_ORIGIN` | The site URL users open, e.g. `https://staging.bixyshop.ir` (https, no port, no path). The default follows the domain of §2 through `SERVICE_URL_WEB`, but that is not proven on a real server yet, and a wrong value blocks every sign-in. |

Optional:

| Variable | Default | Meaning |
|---|---|---|
| `REAL_IP_FROM` | `10.0.0.0/8` | See Notes. |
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

The catalog starts empty. Optional fictional, browse-only games: `api` service → Terminal → `npm run db:seed:demo`.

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

Coolify's database backups cover standalone databases and Services, not a database inside a Git-based Compose application.
Use a scheduled task: **Scheduled Tasks → + Add**, container `db`, frequency `0 3 * * *`, run in a shell, command:

```
pg_dump -U bixy -Fc -f /backups/tmp.dump bixy && mv /backups/tmp.dump /backups/bixy-$(date +%u).dump
```

It keeps one dump per weekday (7 files) in the volume `bixyshop-backups`. Press **Execute now** once and check that it succeeds;
run it by hand before every deploy that brings a new migration (migrations have no way back).

That volume is on the same server. For an off-server copy: **Backups → Storage backups → Add**, target `bixyshop-backups`, with an
S3 / SFTP destination. The dumps are not encrypted, so this is for staging with mock data only; real customer data needs
the encrypted backup of `docs/RELEASE.md` §3. Test a restore before relying on it (PRD §12).

## Notes

- Client IP (F-15): nginx takes the client address from `X-Forwarded-For` only when the peer is in `REAL_IP_FROM`. Coolify's
  proxy connects from the resource's own network, a /24 out of Docker's address pool; the Coolify installer sets that pool to
  `10.0.0.0/8`, hence the default. Check after the first deploy: open the site and look at the `web` log. If the first column
  is your public IP, it is right. If it is a private address (`172.…`, `192.168.…`), Docker was installed with another pool: set
  `REAL_IP_FROM` to that range (e.g. `172.16.0.0/12`). Otherwise all visitors share one set of per-IP limits, and about 20
  sign-in codes per hour lock everybody out. Behind a CDN (ArvanCloud, Cloudflare) the log shows the CDN's address until the
  CDN's ranges are trusted in Coolify's proxy.
- Networks: the file defines none. Coolify joins every service and its proxy to one network per resource, so the extra
  internal networks of the local `compose.yaml` would isolate nothing here.
- HSTS: enable it in Coolify's proxy settings once the domain is final.
- Updates: every deploy rebuilds images and runs `migrate`; migrations are forward-only SQL in
  `apps/api/drizzle/`.
- The repo's `compose.yaml` is for local use (publishes the web port on 127.0.0.1); Coolify uses
  `docker-compose.coolify.yaml` only.

## Checked against Coolify's source (2026-12-23)

Read in the `v4.x` branch and docs of Coolify: generated variables, the per-resource network, the proxy label, one-shot services,
backups. Then this file ran locally with the already built images on a `10.77.0.0/24` network: `migrate` exits 0; `db`, `api`
and `web` healthy with a generated `SERVICE_REALBASE64_32_MFA`; admin provisioning works; a proxied request logs the
visitor's address (with the previous default `10.0.1.0/24` it logged the proxy's). Not checked: a real Coolify server, HTTPS, the
backup command.

## Checked locally (2026-11-29)

The Coolify file (with the Coolify-only `exclude_from_hc` key removed and a local port added) was
built and started with generated values: all services healthy, migrations applied, `/api/health` ok,
OTP sign-in with a Persian-digit phone through nginx (Secure + HttpOnly cookies), resend throttle 429,
dev inbox 404 with a wrong pin, `/api/admin/me` 401 anonymously, admin provisioning inside the `api`
container. Not checked: an actual Coolify server and its magic variables (`SERVICE_URL_WEB`,
`SERVICE_PASSWORD_*`); if `PUBLIC_ORIGIN` comes out empty, set it by hand.
