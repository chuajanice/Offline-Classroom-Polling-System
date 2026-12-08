# Administrator use cases

Pollify Admin reviews a local MySQL copy of instructor accounts. It queues edits until the Docker operator applies an exported change file. Instructor sign-in and classroom activities use the live Docker database.

## Instructor accounts

- Find instructor accounts using search, status filters, sorting, and pagination.
- Review account status, last sign-in, classroom counts, and active session counts.
- Queue a one-time temporary password. Applying the reset ends existing sessions and requires a password change at the next sign-in.
- Queue an activation or a deactivation with a reason. Applying a deactivation ends existing sessions.
- Queue deletion of a deactivated account when no protected classroom, retake, or legacy device records refer to it.

## Administrator access

- Create the first administrator through local registration or `npm run seed:admin`.
- Sign in, sign out, update your own name or password, and end your other sessions.
- Review account security rules, the dashboard, and audit logs. Audit logs support event and date filters.
- Run `npm run audit:purge` to preview or export and purge old entries.

The console shows classroom counts in instructor details. Classroom contents, activities, questions, and student responses stay in the classroom application.
