# Administrator console: test specification

## 1. Scope and approach

- **Automated tests** (`apps/admin/tests`): run with `npm test` from `apps\admin`. They check rules without a database: input validation, token and password helpers, the IP allowlist, throttling, CSV export, and the device-certificate encryption.
- **Integration checks**: run against a MySQL database with the migrations applied. Each case below lists the expected result.
- **Manual checks**: browser checks marked **Manual**. They need Edge and a device.

## 2. Automated tests

| Area | File | Count | Covers |
|---|---|---|---|
| Admin security helpers | `security.test.ts` | 12 | session tokens, same-origin check, secure-cookie rule, idle timeout, limiter |
| IP allowlist | `ip-allowlist.test.ts` | 6 | single address, ranges, loopback, IPv4-mapped addresses, bad entries |
| Audit query | `audit-query.test.ts` | 5 | event names, date ranges |
| Device CA | `device-ca.test.ts` | 4 | key encryption round trip, wrong passphrase, signing-request format, revocation reason |
| Device registration | `device-registration.test.ts` | 5 | student number, instructor owner, in-person check, label, filters |
| Enrollment codes | `enrollment-code.test.ts` | 4 | format, normalisation, look-alike characters, hashing |
| Profile and settings | `profile-settings.test.ts` | 5 | password length, required current password, name, settings |
| Administrator management | `administrator-management.test.ts` | 3 | new administrator fields, deactivation reason, reactivation |
| Audit export | `audit-export.test.ts` | 2 | CSV quoting and row layout |

Last run: **40 passing, 0 failing** (`npm test`).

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
| PWD-01 | New administrator signs in with temporary password | Create an administrator; sign in | `mustChangePassword: true` |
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
| INS-04 | Deactivate with reason | PATCH deactivate, reason of 5+ characters | 200; sessions ended; audit entry with reason |
| INS-05 | Deactivate twice | PATCH deactivate again | 409 |
| INS-06 | Reactivate | PATCH activate | 200 |
| INS-07 | Password reset | POST reset-password | 200; temporary password shown once; `Cache-Control: no-store` |
| INS-08 | Reset invalidates old password | Sign in with old password | Refused |
| INS-09 | Temporary password stored only as hash | Inspect row | `passwordHash` starts with `$argon2id$`; no plain text |
| INS-10 | Deactivated instructor cannot sign in | Sign in to classroom app | "This account is disabled" |

### 3.4 Administrator accounts

| ID | Case | Steps | Expected |
|---|---|---|---|
| ADM-01 | Create administrator | POST `/api/admin/administrators` | 201; temporary password returned once |
| ADM-02 | Duplicate email, any case | Create the same email in capitals | 409 `EMAIL_TAKEN` |
| ADM-03 | Invalid email | Create with a malformed email | 400 |
| ADM-04 | Deactivate yourself | PATCH own id | 409 `SELF_CHANGE` |
| ADM-05 | Deactivate another with reason | PATCH with reason | 200; their sessions ended |
| ADM-06 | Deactivate with short reason | PATCH with a 2-character reason | 400 |
| ADM-07 | Reactivate | PATCH active true | 200; sign-in works |
| ADM-08 | Remove test account with records | `accounts:remove` on an administrator who registered a device | Skipped with reason |

### 3.5 Device registry and enrollment

| ID | Case | Steps | Expected |
|---|---|---|---|
| DEV-01 | Register student device | POST with student number and in-person check | 201; status ACTIVE |
| DEV-02 | Second active device for the same student | POST same student number | 409 `DUPLICATE_OWNER` |
| DEV-03 | Register without in-person check | POST with check unticked | 400 |
| DEV-04 | Register instructor device | POST with instructor id | 201 |
| DEV-05 | Instructor id that does not exist | POST with unknown id | 404 |
| DEV-06 | Deactivate and history | PATCH deactivate with reason; open detail | Status INACTIVE; history lists the change |
| DEV-07 | Replacement after deactivation | Register same student again | 201 |
| DEV-08 | Reactivate while replacement active | PATCH activate | 409 `DUPLICATE_OWNER` |
| DEV-09 | Create enrollment code | POST `/api/admin/devices/{id}/enrollment-codes` | 201; code shown once |
| DEV-10 | Enrollment code for inactive device | POST for inactive device | 409 |
| DEV-11 | Enrollment lookup | Classroom app POST `/api/enroll/lookup` | 200 with device name; code not used |
| DEV-12 | Enrollment complete | Device sends a valid signing request | 201; certificate verifies against the CA |
| DEV-13 | Reuse of a used code | Repeat DEV-12 | 400 |
| DEV-14 | Expired code | Set `expires_at` to the past | 400 |
| DEV-15 | Wrong code / malformed code | Enter `AAAAA-BBBBB` or `x; DROP` | 400 |
| DEV-16 | Internal endpoint on public port | POST `/api/internal/enroll/lookup` on 3001 | 404 |
| DEV-17 | Internal listener without secret | POST to 127.0.0.1:3002 without secret | 404 |
| DEV-18 | Enrollment rate limit | 12 failed lookups from one browser address | 429 for 15 minutes |
| DEV-19 | Admin app stopped | Classroom enrollment with admin app off | 503 with clear message |
| DEV-20 | Enrollment in the browser | **Manual.** Enter code at `/enroll` in Edge | "This device is enrolled as ..."; certificate Active on device page |

### 3.6 Certificates

| ID | Case | Steps | Expected |
|---|---|---|---|
| CER-01 | Issue from valid signing request | POST `/api/admin/devices/{id}/certificates` | 201; certificate verifies with OpenSSL |
| CER-02 | Certificate properties | Inspect certificate | One year; CA:FALSE; client authentication only |
| CER-03 | Name does not match device | Signing request CN different from identifier | 400 `CSR_NAME_MISMATCH` |
| CER-04 | Malformed request | Text that is not a PEM request | 400 `INVALID_CSR` |
| CER-05 | RSA key | RSA signing request | 400 (ECDSA P-256 required) |
| CER-06 | Inactive device | Issue for an inactive device | 409 |
| CER-07 | Replacement | Issue a second certificate | First certificate REVOKED with "Replaced by a newer certificate" |
| CER-08 | Revoke with reason | PATCH revoke with reason | 200; status REVOKED |
| CER-09 | Revoke twice | PATCH revoke again | 409 |
| CER-10 | Locked CA | Start server without the CA passphrase, then issue | 503 `CA_UNAVAILABLE` |
| CER-11 | No private key in responses | Inspect every certificate response | No `PRIVATE` text |
| CER-12 | CA creation refuses overwrite | Run `ca:create` where a CA exists | "already exists"; nothing changed |

### 3.7 Audit log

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

### 3.8 Settings and profile

| ID | Case | Steps | Expected |
|---|---|---|---|
| SET-01 | Change system name | PATCH settings with a valid name | 200; value shown on reload |
| SET-02 | Name too short | PATCH with 1 character | 400 |
| SET-03 | Security value in request | PATCH with `sessionLifetimeHours` | Ignored; policy unchanged |
| SET-04 | Rename own profile | PATCH profile name with extra spaces | Saved with single spaces |
| SET-05 | Sign out other sessions | POST `/api/admin/profile/sessions` | Other sessions refused; this one works |

### 3.9 Test-account removal

| ID | Case | Steps | Expected |
|---|---|---|---|
| RMV-01 | Preview | `accounts:remove -- --email x` | "WOULD REMOVE"; nothing changed |
| RMV-02 | Instructor with classroom | Preview for an instructor who owns a classroom | "SKIPPED ... owns 1 classroom(s)" |
| RMV-03 | Unknown email | Preview for an address that does not exist | "no account with this email" |
| RMV-04 | Confirm without export folder | `--confirm`, no `AUDIT_EXPORT_DIR` | Refused; nothing removed |
| RMV-05 | Export then remove | `--confirm` with a valid folder | Export file written; account gone; ACCOUNT_REMOVED recorded |
| RMV-06 | No password in export | Search export file for the hash | Not found |

## 4. Manual checks (browser)

| ID | Check | Expected |
|---|---|---|
| UI-01 | Sidebar item glows when current or hovered | Current item glows; hover glows softly |
| UI-02 | Administrator pages render in the professor-style design | Sidebar, cards, buttons per style |
| UI-03 | Server time on dashboard | Right of the heading |
| UI-04 | Device page Actions panel | Compact, not stretched |
| UI-05 | Certificate page opens | No 404 |
| UI-06 | Tab icon | Pollify logo |

## 5. Known gaps

- DEV-20 (browser enrollment with IndexedDB storage) has been verified by running the same key and signing-request steps in Node. It has not been run in a real browser.
- Scheduled audit purge is not automated; it is run by hand.
- Certificate revocation is recorded in the database; no revocation list (CRL) is published to devices yet.
