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

## Main pages

| Page | Route | Purpose |
|---|---|---|
| Sign in | `/admin/login` | Administrator sign-in |
| Dashboard | `/admin/dashboard` | Counts and recent security events |
| Instructors | `/admin/instructors` | Instructor accounts: list, detail, activate, deactivate, reset password |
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
