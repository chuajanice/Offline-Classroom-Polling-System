# Administrator console: test specification

## 1. Scope and approach

- **Automated tests** (`apps/admin/tests`): run with `npm test` from `apps\admin`. They check rules without a database: input validation, token and password helpers, sign-in throttling, the displayed account security rules, and CSV export.
- **Integration checks**: run against a MySQL database with the migrations applied. Each case below lists the expected result.
- **Manual checks**: browser checks marked **Manual**. Use a browser on the Windows Admin computer and a second device on the classroom LAN.

## 2. Automated tests

| Area | File | Count | Covers |
|---|---|---|---|
| Admin security helpers | `security.test.ts` | 6 | session tokens, same-origin check, secure-cookie rule, idle timeout, limiter |
| Audit query | `audit-query.test.ts` | 5 | event names, date ranges |
| Profile and account security | `profile-settings.test.ts` | 5 | password length, required current password, first registration, profile name, security rules |
| Instructor sync | `tests/admin-workflows.test.ts` | 1 | queued edits remain local, Docker apply changes live accounts, repeated files are safe, and a pull acknowledges results |
| Audit export | `audit-export.test.ts` | 2 | CSV quoting and row layout |


## 3. Integration test cases

Preconditions: migrations applied; one administrator (`admin@pollify.local`) exists; the seed command has run.

### 3.1 Sign-in and sessions

| ID | Case | Steps | Expected |
|---|---|---|---|
| AUTH-01 | Sign in with correct credentials | POST `/api/admin/auth/login` | 200; `admin_session` cookie set (HttpOnly, SameSite=Strict, Secure over HTTPS) |
| AUTH-02 | Wrong password | POST with wrong password | 401, generic message |
| AUTH-03 | Unknown email | POST with unknown email | 401, same message as AUTH-02 |
| AUTH-04 | Disabled account, correct password | Deactivate, then sign in | 403 `ACCOUNT_DISABLED` |
| AUTH-05 | Open session after deactivation | Deactivate while signed in, then call an API | 401 |
| AUTH-06 | Session expiry | Set `expires_at` to the past, call an API | 401; row removed |
| AUTH-07 | Idle timeout | Set `last_used_at` to 31 minutes ago, call an API | 401; row removed |
| AUTH-08 | Session still active at 29 minutes idle | Set `last_used_at` to 29 minutes ago | 200 |
| AUTH-09 | Per-email throttle | 5 wrong passwords for one email, then one more | 429 with `Retry-After` |
| AUTH-10 | Per-computer throttle | 20 wrong passwords from one computer, then one more | 429 |
| AUTH-11 | Forged client-address header | Send `X-Pollify-Client-IP` from a visitor | Ignored; audit records the real address |
| AUTH-12 | Sign-out | POST `/api/admin/auth/logout` | 200; session row removed; cookie cleared |
| AUTH-13 | Cross-site request | POST with a different Origin | 403 `BAD_ORIGIN` |
| AUTH-14 | Not signed in | Call a protected API | 401 |
| AUTH-15 | Instructor cookie on admin pages | Send an `instructor_session` cookie | Redirected to sign-in |

### 3.2 Forced password change

| ID | Case | Steps | Expected |
|---|---|---|---|
| PWD-01 | Administrator flagged for a password change signs in | Use a test account with `must_change_password` set; sign in | `mustChangePassword: true` |
| PWD-02 | Blocked from APIs until changed | Call `/api/admin/instructors` | 403 `PASSWORD_CHANGE_REQUIRED` |
| PWD-03 | Redirected from pages until changed | Open `/admin/instructors` | Redirect to `/admin/profile` |
| PWD-04 | Profile still opens | Open `/admin/profile` | 200 |
| PWD-05 | Change password | POST `/api/admin/profile/password` with the correct current password | 200; pages and APIs open |
| PWD-06 | Wrong current password | POST with a wrong current password | 400, nothing changes |
| PWD-07 | Short new password | POST with 11 characters | 400 |
| PWD-08 | Password change ends other sessions | Two sessions; change in one | Other session refused; this one works |

### 3.3 Instructor accounts

| ID | Case | Steps | Expected |
|---|---|---|---|
| INS-01 | List with search and filter | `?q=maria&status=active` | Only matching active accounts |
| INS-02 | Detail shows counts only | Open an instructor | Classroom count and session count; no classroom names |
| INS-03 | Deactivate without reason | PATCH deactivate with a short reason | 400 |
| INS-04 | Deactivate with reason | PATCH deactivate, reason of 5+ characters | 202; queued. Apply on Docker to end live sessions. |
| INS-05 | Deactivate twice | PATCH deactivate again | 409 |
| INS-06 | Reactivate | PATCH activate | 202; account reactivates on Docker apply |
| INS-07 | Password reset | POST reset-password | 202; temporary password shown once; `Cache-Control: no-store` |
| INS-08 | Reset invalidates old password | Sign in with old password | Refused |
| INS-09 | Temporary password stored only as hash | Inspect row | `passwordHash` starts with `$argon2id$`; no plain text |
| INS-10 | Deactivated instructor cannot sign in | Sign in to classroom app | "This account is disabled" |

### 3.4 Independent startup

| ID | Case | Steps | Expected |
|---|---|---|---|
| SEP-01 | Classroom starts by itself | Leave Admin off, run the classroom service, and open the join page | Join page renders and accepts a valid session code |
| SEP-02 | Admin starts by itself | Keep MySQL running, stop the classroom app, and start Admin | Sign-in and instructor list work over local HTTPS |
| SEP-03 | Admin is host-only | Try Admin using the Windows LAN IP from a second device | Connection refused or times out |
| SEP-04 | Removed routes and port | Request `/enroll`, `/api/internal/enroll/lookup`, and `/admin/devices` on their former hosts, then check port `3002` | Routes return 404 and the private port has no listener |
| SEP-05 | Database-only update | Run `python deploy.py migrate` on the Docker host twice | First run applies pending migrations; second reports none; existing classroom and MySQL containers retain their state |

### 3.5 Audit log

| ID | Case | Steps | Expected |
|---|---|---|---|
| AUD-01 | Sign-in and sign-out recorded | Sign in and out | Entries ADMIN_LOGIN and ADMIN_LOGOUT |
| AUD-02 | Failed sign-in recorded | Wrong password | ADMIN_LOGIN_FAILED |
| AUD-03 | Filter by event | Event = INSTRUCTOR_DEACTIVATED | Only those entries |
| AUD-04 | Reversed date range | End before start | 400 |
| AUD-05 | Malformed event name | `x' OR 1=1` | 400 |
| AUD-06 | No secrets stored | Search metadata for password or token | No matches |
| AUD-07 | Dry-run retention | `npm run audit:purge` | Count only; nothing removed |
| AUD-08 | Confirm without export folder | `audit:purge -- --confirm` with no `AUDIT_EXPORT_DIR` | Refused; nothing removed |
| AUD-09 | Export folder is a file | `AUDIT_EXPORT_DIR` pointing to a file | Refused; nothing removed |
| AUD-10 | Export then remove | `--confirm` with a valid folder | CSV written; entries removed; AUDIT_PURGED recorded |
| AUD-11 | Export file contents | Open the CSV | Header row; one row per removed entry |

### 3.6 Account security and profile

| ID | Case | Steps | Expected |
|---|---|---|---|
| SET-01 | Read account security rules | Open `/admin/settings` | Rules shown as read-only values |
| SET-04 | Rename own profile | PATCH profile name with extra spaces | Saved with single spaces |
| SET-05 | Sign out other sessions | POST `/api/admin/profile/sessions` | Other sessions refused; this one works |

### 3.7 Instructor sync

| ID | Case | Steps | Expected |
|---|---|---|---|
| SYN-01 | Pull over SSH | Run `start-admin.bat pull` | Local account snapshot updated; operator login preserved |
| SYN-02 | Review offline | Stop the Docker service, then sign in to Windows Admin | Previously pulled accounts and local pending changes are available |
| SYN-03 | Queue without publishing | Deactivate in Admin, then check live sign-in before applying | Current Docker account stays active |
| SYN-04 | Apply and pull again | Export on Windows, apply on Docker, and pull on Windows | Live account changes once and Admin acknowledges the request |
| SYN-05 | Wrong source | Apply a file to a different Docker database | Command rejects the file before account updates |

## 4. Manual checks (browser)

| ID | Check | Expected |
|---|---|---|
| UI-01 | Sidebar item glows when current or hovered | Current item glows; hover glows softly |
| UI-02 | Administrator pages render in the professor-style design | Sidebar, cards, buttons per style |
| UI-03 | Server time on dashboard | Right of the heading |
| UI-06 | Tab icon | Pollify logo |

## 5. Known gaps

- Scheduled audit purge is not automated; it is run by hand.
