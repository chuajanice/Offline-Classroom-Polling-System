# Administrator database

The administrator console uses the same MySQL database as the classroom app. Tables shown below are
the ones the console reads or writes. Classroom tables (`classrooms`, `activities`, and so on) are
omitted except where an administrator's rules check them.

## Database diagram

```mermaid
erDiagram
  SYSTEM_ADMINISTRATORS ||--o{ ADMINISTRATOR_SESSIONS : "signs in with"
  SYSTEM_ADMINISTRATORS ||--o{ REGISTERED_DEVICES : "registers"
  SYSTEM_ADMINISTRATORS ||--o{ DEVICE_CERTIFICATES : "issues"
  SYSTEM_ADMINISTRATORS ||--o{ DEVICE_ENROLLMENT_CODES : "creates"
  SYSTEM_ADMINISTRATORS ||--o{ SYSTEM_SETTINGS : "last changed by"
  INSTRUCTORS ||--o{ INSTRUCTOR_SESSIONS : "signs in with"
  INSTRUCTORS ||--o{ REGISTERED_DEVICES : "owns (instructor devices)"
  REGISTERED_DEVICES ||--o{ DEVICE_CERTIFICATES : "holds"
  REGISTERED_DEVICES ||--o{ DEVICE_ENROLLMENT_CODES : "enrolled with"

  SYSTEM_ADMINISTRATORS {
    int id PK
    string full_name
    string email UK
    string password_hash "Argon2id only"
    bool is_active
    bool must_change_password
    datetime created_at
    datetime last_login_at
  }
  ADMINISTRATOR_SESSIONS {
    int id PK
    int administrator_id FK
    char64 token_hash UK "SHA-256 only"
    datetime expires_at
    datetime last_used_at
  }
  INSTRUCTORS {
    int id PK
    string full_name
    string email UK
    string password_hash
    bool is_active
    bool must_change_password
    datetime last_login_at
  }
  INSTRUCTOR_SESSIONS {
    int id PK
    int instructor_id FK
    char64 token_hash UK
    datetime expires_at
  }
  REGISTERED_DEVICES {
    int id PK
    string device_identifier UK "random, not secret"
    string label
    string owner_type "STUDENT or INSTRUCTOR"
    int instructor_id FK "nullable"
    string student_reference "school number, never a name"
    string status "ACTIVE or INACTIVE"
    datetime verified_at
    int verified_by
    int registered_by FK
  }
  DEVICE_CERTIFICATES {
    int id PK
    int device_id FK
    string serial_number UK
    string subject
    datetime issued_at
    datetime expires_at
    string status "ACTIVE or REVOKED"
    datetime revoked_at
    string revocation_reason
    int issued_by FK
  }
  DEVICE_ENROLLMENT_CODES {
    int id PK
    int device_id FK
    char64 code_hash UK "SHA-256 only"
    datetime expires_at
    datetime used_at "set once"
    int created_by FK
  }
  AUDIT_LOGS {
    int id PK
    int actor_id "no foreign key, history survives"
    string actor_role
    string action
    string resource_type
    string resource_id
    string description
    string ip_address
    json metadata "no secrets"
    datetime created_at
  }
  SYSTEM_SETTINGS {
    int id PK
    string key UK
    string value
    int updated_by FK
    datetime updated_at
  }
```

## Table notes

- **system_administrators**: administrator accounts. Created only by the seed command or by an existing administrator.
- **administrator_sessions**: one row per active administrator session. Ends after 4 hours or 30 minutes of inactivity.
- **instructors**: classroom (professor) accounts. Administrators can activate, deactivate, and reset them.
- **instructor_sessions**: one row per active instructor session.
- **registered_devices**: the device registry. A student device stores only the school student number.
- **device_certificates**: metadata for each issued certificate. The certificate authority's private key is not stored here or anywhere in the database.
- **device_enrollment_codes**: one-time codes. Only the hash is stored; a code is marked used when consumed.
- **audit_logs**: append-only. `actor_id` has no foreign key on purpose, so records survive account removal. Old entries are exported and removed by the 7-day command.
- **system_settings**: general, non-security settings (system name, institution name).

## Deletion rules

- Deleting an administrator or instructor cascades only to their sessions.
- Accounts with registered devices, certificates, enrollment codes, classrooms, or retake records cannot be deleted (foreign keys restrict deletion).
