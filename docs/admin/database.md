# Instructor sync databases

The classroom app uses the live Docker MySQL database. The Windows Admin app uses a dedicated local MySQL database. Both use the same Prisma schema and migration history.

| Location | Tables or records | Purpose |
|---|---|---|
| Windows Admin | `system_administrators`, `administrator_sessions`, `audit_logs` | Local sign-in, sessions, and audit logs |
| Windows Admin | `admin_instructor_snapshots` | Instructor name, email, status, dates, and classroom and session counts from the last pull |
| Windows Admin | `pending_instructor_changes` | Queued requests awaiting a Docker receipt. A pending password reset stores only its temporary password hash. |
| Docker | `instructors`, `instructor_sessions` | Live instructor accounts and sessions. Applying a password reset or deactivation ends live sessions. |
| Docker | `pollify_sync_identity`, `instructor_change_receipts` | Identifies the source database and records each applied or rejected request exactly once |

The pull transaction refreshes the local snapshot and acknowledges requests whose receipts Docker returned. Account changes are applied only by the Docker host command. Docker rechecks that the account matches the exported ID and email. MySQL constraints protect classroom, retake, and legacy device history from deletion.

Existing device records are retained for history. The installer adds tables for account sync.
