# Administrator use cases

## Use-case diagram

```mermaid
flowchart LR
  ADM([Administrator])
  INS([Instructor])
  DEV([Device / browser])
  CLI([Command line])

  subgraph Console["Administrator console"]
    UC1((Sign in and out))
    UC2((Manage own profile and password))
    UC3((View dashboard))
    UC4((Manage instructor accounts))
    UC5((Reset instructor password))
    UC6((Manage administrator accounts))
    UC7((Register devices))
    UC8((Create enrollment codes))
    UC9((Issue certificates))
    UC10((Revoke or replace certificates))
    UC11((View audit logs))
    UC12((Change general settings))
    UC13((View security policy))
    UC14((Purge old audit logs))
    UC15((Remove test accounts))
    UC16((Create the first administrator))
    UC17((Create the device CA))
  end

  ADM --> UC1
  ADM --> UC2
  ADM --> UC3
  ADM --> UC4
  ADM --> UC5
  ADM --> UC6
  ADM --> UC7
  ADM --> UC8
  ADM --> UC9
  ADM --> UC10
  ADM --> UC11
  ADM --> UC12
  ADM --> UC13
  CLI --> UC14
  CLI --> UC15
  CLI --> UC16
  CLI --> UC17
  DEV -. "enters one-time code\n(classroom app)" .-> UC8
  INS -. "signs in with a\nnew password" .-> UC2
```

## What an administrator can do

### Sign-in and account security
- Sign in with email and password; sign out.
- Sessions last 4 hours and end after 30 minutes without activity.
- Repeated failed sign-ins are throttled per email (5 in 15 minutes) and per computer (20 in 15 minutes).
- Change own name and password (current password required; new password at least 12 characters).
- See own active sessions, and sign out all other sessions.

### Dashboard
- Counts of instructors (total, active, inactive), active administrator sessions.
- Recent administrator and security events.
- Database connection status, application status, server time.

### Instructor accounts
- List instructors with search, status filter, sorting and pagination.
- View an instructor's account details: status, last sign-in, classroom count, open sessions (counts only).
- Activate an account; deactivate it with a recorded reason (open sessions end at once).
- Reset an instructor's password: a random temporary password is shown once; the instructor must change it at next sign-in.

### Administrator accounts
- List administrator accounts.
- Create an administrator: a temporary password is shown once; the new administrator must change it at first sign-in.
- Activate or deactivate another administrator (a reason is required); an administrator cannot change their own account here.

### Device registry
- Register a student device (school student number) or an instructor device, after an in-person school ID check.
- One active device per student number and per instructor.
- Activate or deactivate a device with a recorded reason; view each device's history.
- Create a one-time enrollment code for an active device (valid 15 minutes, works once).

### Device certificates
- Issue a one-year certificate from a device's signing request (the name must match the device identifier; the key must be ECDSA P-256).
- Issuing a new certificate replaces, and revokes, the previous one.
- List certificates by status (active, expired, revoked); revoke a certificate with a reason.

### Audit logs
- View records of sign-ins, sign-outs, failed sign-ins, account and device changes, certificate events and purges.
- Filter by event and date range. Entries cannot be edited or deleted from the interface.

### Settings
- Change the system name and institution name.
- View the security policy (read-only): session length, idle timeout, login limits, password length, enrollment code validity, certificate validity.

### Command-line only
- Create the first administrator (`seed:admin`) and the device CA (`ca:create`).
- Export and purge audit entries older than 7 days (`audit:purge`).
- Export and remove named test accounts that own no classroom or device data (`accounts:remove`).

## What an administrator cannot do
- See classroom names, activities, questions, answers, or student responses.
- Impersonate an instructor.
- Read or export any password, password hash, session token, enrollment code, or private key.
- Delete the audit log from the interface.
- Remove their own account, or the last active administrator.
- Change security policy values from the interface.
