# Pollify Admin

Pollify Admin is a localhost-only Windows application for instructor account management. It runs through `start-admin.bat` and uses a dedicated local MySQL database. The Docker deployment runs the classroom app and its live MySQL database. Admin can open, review previously imported accounts, and queue changes while the Docker host is unavailable.

| File | Contents |
|---|---|
| [Use cases](use-cases.md) | Instructor account actions and administrator sign-in |
| [Database](database.md) | Local snapshots, pending changes, and Docker receipts |
| [Test specification](test-spec.md) | Automated tests and manual checks |

## Run the admin console on Windows

### First setup

1. On the Docker host, update to the same `janice` checkout as Windows and run `python3 deploy.py migrate`. Keep the existing Docker database volume. MySQL must be running for instructor exports. Confirm that you can SSH to the Docker host from Windows with a verified host key and an authorized key or SSH agent. The account needs access to the Pollify checkout and permission to run its Docker commands.
2. On Windows, install Node.js with npm, MySQL, and the OpenSSH client. Create a dedicated local MySQL database such as `pollify_admin_local`. Create or use a local MySQL account with permission to migrate and use this database. Keep the classroom database separate.
3. Copy `apps/admin/.env.example` to `apps/admin/.env`. Set `DATABASE_URL` to the **local** database, for example `mysql://pollify_admin:YOUR_PASSWORD@127.0.0.1:3306/pollify_admin_local`. Percent-encode special characters in the password. Set `POLLIFY_DOCKER_SSH_TARGET` to your SSH login (such as `operator@school-docker-host`) and `POLLIFY_DOCKER_REPO_DIR` to the full checkout path on the Docker host (such as `/srv/pollify`). The documented SSH command uses a Linux or WSL shell and Python 3 on the Docker host.
4. Set `PORT=3001` and `ADMIN_CERT_DIR="../../certificates"` for the default layout. Use the existing `pollify-admin-cert.pem` and `pollify-admin-key.pem` pair if the certificate covers `localhost`, or create one with the [HTTPS instructions](../../README.md#3-prepare-the-https-certificates).
5. From the repository root in PowerShell, run the following. Use `setup` and `migrate-local` again after pulling updates to Admin.

   ```powershell
   .\start-admin.bat setup
   .\start-admin.bat migrate-local
   .\start-admin.bat pull
   .\start-admin.bat
   ```

Open [the Admin sign-in page](https://localhost:3001/admin/login) on the same Windows computer. On first use, create the first administrator on the local registration page or run `npm run seed:admin` from `apps/admin`. The login belongs to the local Admin database.

### Pull, edit, and apply instructor changes

1. **Pull from Docker on Windows.** Run `.\start-admin.bat pull` from the repository root. It runs the read-only instructor export over SSH and replaces the local instructor snapshot in one transaction. It also brings back the results of previously transferred changes. Existing local Admin accounts and unrelated databases are preserved.
2. **Queue the edits in Admin.** Open an instructor account and queue an activation, deactivation, password reset, or eligible deletion. The live classroom app keeps using the current account settings. A temporary password is shown once and works only after the reset is applied. You can cancel a pending request before it is exported.
3. **Export and transfer the changes from Windows.** Use a new filename in a private directory you control. Replace the SSH login and remote path in this example with your own. Use the same trusted Docker host as the pull.

   ```powershell
   $Changes = Join-Path $env:USERPROFILE "instructor-changes.json"
   .\start-admin.bat export-changes $Changes
   scp $Changes operator@school-docker-host:instructor-changes.json
   ```

4. **Apply the changes on the Docker host.** From the repository folder on that host, run:

   ```bash
   python3 deploy.py apply-admin-changes ~/instructor-changes.json
   ```

   Review the applied and rejected counts. A request can be rejected if the account no longer matches the export or is protected by history. The command is safe to rerun with the same file and does not restart the classroom app.
5. **Pull again on Windows.** Run `.\start-admin.bat pull` to refresh the local accounts and show the outcomes in Admin. Keep the change file private until the results are confirmed, then remove your copies and use a new file for the next batch. The file can contain temporary password hashes. Plaintext passwords, instructor password hashes from Docker, student records, classroom contents, and session tokens are excluded from the Docker-to-Windows pull.

### Daily startup

Double-click `start-admin.bat` or run `.\start-admin.bat` and open [the Admin sign-in page](https://localhost:3001/admin/login). Keep the launcher open. Pull whenever you need current instructor data from Docker.

## Main pages

| Page | Route | Purpose |
|---|---|---|
| Sign in | `/admin/login` | Local administrator sign-in |
| Dashboard | `/admin/dashboard` | Instructor snapshot counts and local security events |
| Instructors | `/admin/instructors` | Find accounts, queue changes, and review pending status |
| Audit logs | `/admin/audit-logs` | Local sign-in, account requests, and sync outcomes |
| Settings | `/admin/settings` | Read-only account security rules |
| My profile | `/admin/profile` | Administrator's own name, password, and sessions |

Local audit logs can be previewed with `npm run audit:purge` from `apps/admin`. Add `-- --confirm` to export and remove old entries after you configure `AUDIT_EXPORT_DIR`.
