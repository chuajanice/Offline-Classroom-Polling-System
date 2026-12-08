# Pollify Administrator Console: documentation

This folder documents the administrator application (`apps/admin`): what an administrator can do,
how the data is organised, and how it is tested.

| File | Contents |
|---|---|
| [use-cases.md](use-cases.md) | Use-case diagram and the full list of what an administrator can do |
| [database.md](database.md) | Database diagram (tables and relationships used by the administrator console) |
| [test-spec.md](test-spec.md) | Test specification: automated tests and manual test cases |

## What the administrator console is

A separate Next.js application on its own HTTPS port (3001), using the same MySQL database as the
classroom app. It is reachable only from the admin computer and the addresses listed in
`ADMIN_ALLOWED_IPS`. Students keep no accounts; they are never administrators.

For a container deployment and first-time admin setup, see [Docker setup](../DOCKER-SETUP.md).

## Run the admin console on Windows

The batch launcher is for the native Windows setup, where the classroom app and MySQL also run directly on the computer. It uses the same database and Prisma schema as the classroom app. The default Docker stack runs its own admin service and keeps device enrollment inside its container network.

### One-time setup

1. Start MySQL. Apply any pending migrations from the repository root using the [Windows classroom setup commands](../../README.md#prepare-the-windows-preview).
2. Copy `apps/admin/.env.example` to `apps/admin/.env`. Set `DATABASE_URL` to the same MySQL server and database as the classroom preview. Use `PORT=3001` and an empty `ADMIN_ALLOWED_IPS=` to keep admin access local. Leave the classroom port separate.
3. Set `ADMIN_CERT_DIR="../../certificates"` if you generated `pollify-admin-cert.pem` and `pollify-admin-key.pem` with the [repository certificate instructions](../../README.md#3-prepare-the-https-certificates). Use the existing pair if it already covers localhost.
4. For device enrollment, set the same `ENROLLMENT_SHARED_SECRET` in both apps. Keep the classroom `ADMIN_INTERNAL_URL=http://127.0.0.1:3002` and set the admin device CA directory and passphrase. Reuse the existing CA files and passphrase if devices have already enrolled.

From the repository root, run this once and after each update to install dependencies, generate the admin Prisma client, and build the console:

```powershell
.\start-admin.bat setup
```

If you need to create the first administrator or initialize a new device CA, run these from `apps/admin` after setup. Skip the CA command if you already have a CA you intend to keep.

```powershell
npm run seed:admin
npm run ca:create
```

### Daily startup

Double-click `start-admin.bat` in the repository root or run it from PowerShell:

```powershell
.\start-admin.bat
```

Open `https://localhost:3001/admin/login` on the same computer. Keep the terminal window open while using Admin and press Ctrl+C to stop it.

## Main pages

| Page | Route | Purpose |
|---|---|---|
| Sign in | `/admin/login` | Administrator sign-in |
| Dashboard | `/admin/dashboard` | Counts and recent security events |
| Instructors | `/admin/instructors` | List accounts, activate or deactivate them, reset passwords, and delete deactivated accounts that have no related classroom, retake, or device history |
| Devices | `/admin/devices` | Device registry: register, activate, deactivate, enrollment codes, history |
| Certificates | `/admin/certificates` | Device certificates: issued, expired, revoked |
| Administrators | `/admin/administrators` | Create and deactivate administrator accounts |
| Audit logs | `/admin/audit-logs` | Read-only record of actions and security events |
| Settings | `/admin/settings` | General details (editable); security policy (read-only) |
| My profile | `/admin/profile` | Own name, password, and sessions |

## Command-line tools (run from `apps\admin`)

| Command | Purpose |
|---|---|
| `npm run seed:admin` | Create the first administrator (one time, hidden password prompt) |
| `npm run ca:create` | Create the device certificate authority (one time) |
| `npm run audit:purge` | Preview entries older than 7 days |
| `npm run audit:purge -- --confirm` | Export those entries to CSV, then remove them |
| `npm run accounts:remove -- --email ...` | Preview removal of named test accounts |
| `npm run accounts:remove -- --email ... --confirm` | Export, then remove named test accounts |

## Security rules that apply everywhere

- Passwords are stored only as Argon2id hashes. Session and enrollment tokens are stored only as SHA-256 hashes.
- The certificate authority private key is encrypted with a passphrase, stays on the admin computer, and is never returned by any interface.
- Every change made by an administrator is recorded in the audit log, without passwords, tokens or keys.
- Administrators cannot see classroom contents, activities, questions, or student responses.
- Security settings (session length, idle timeout, login limits, password length) are fixed in code and shown read-only.

## Device enrollment

Register the device in the admin console, generate a one-time code, and enter it on the target browser at the classroom app’s `/enroll` page. The code expires after 15 minutes and can be used once. The certificate has a unique serial number and is issued to the registered device identifier. Browser enrollment creates a non-exportable private key in that browser profile. Copying the public certificate alone does not let another device use it. The key is scoped to the browser profile and site origin. If the profile is cleared or the classroom URL changes, ask the administrator for a new enrollment code. Issuing a replacement revokes the previous certificate.
