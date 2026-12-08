# Pollify · Offline Classroom Polling System

Pollify is designed to run **only on the school's local network**. Run it on a school computer or an on-premises server and share the classroom HTTPS address with instructors and students on the approved school LAN. Keep Pollify off cloud hosts and public URLs. Leave router port forwarding and public tunnels disabled.

Internet access may be needed to install tools, pull Docker images, and build updates. Once the stack is running, classroom devices only need a connection to the Pollify host over the LAN. Keep the host powered on during activities.

| Role | What they do |
| --- | --- |
| Instructor | Manages classrooms and activities, opens sessions, shares join codes, and reviews scores and reports. |
| Student | Joins with a session code and submits answers. When time runs out, Pollify grades the last answers saved by the server. The first Back or Home attempt shows a warning. The second saves the current score before leaving. |
| System administrator | Manages instructor accounts through a separate Windows console with its own sign-in and audit logs. |

## How to open Pollify

| Situation | What to do |
| --- | --- |
| Set up the school Docker host for the first time | [Prepare the host](#1-prepare-the-school-host), [bind the classroom port](#2-bind-the-classroom-port-to-one-lan-address), [prepare HTTPS](#3-prepare-the-https-certificates), and [deploy](#4-deploy-or-update-locally). |
| Update an existing Docker installation | Pull `janice` and run [`python deploy.py`](#4-deploy-or-update-locally). The container applies pending migrations during startup. |
| Open an existing Docker installation for class | [Start the existing containers](#start-the-existing-docker-stack) and open the classroom HTTPS address. |
| Apply migrations to Docker MySQL only | [Run the database update command](#update-only-the-docker-database). |
| Copy instructor accounts or apply Admin edits | [Sync instructor accounts](#sync-instructor-accounts-between-windows-and-docker). |
| Run the admin console on Windows | [Set up the admin console and run `start-admin.bat`](#start-admin-on-windows-without-docker). |
| Preview on Windows without Docker | [Prepare the local database and build](#start-on-a-lan-ip-without-docker), then run the LAN startup commands. |
| Join as a student or instructor | Connect to the approved LAN, trust the school's HTTPS CA, and open the full `https://<LAN_IP>:<APP_PORT>` address shared by the host. Students use the session code and instructors choose **Log in**. |

## 1. Prepare the school host

- Install Git, Python 3, Docker Engine with Docker Compose **2.24.4 or newer**, and mkcert. For Windows with Docker Engine inside Ubuntu on WSL 2, follow the [tool installation guide](docs/DOCKER-SETUP.md#install-the-tools). In the commands below, use `python3` where your system uses that name for Python 3.
- Connect the host and classroom devices to the approved school LAN. Find the host's school-network IPv4 address with `ipconfig` in Windows PowerShell or `ip -4 -brief addr` on Linux. Ask school IT for a DHCP reservation if possible so the address stays the same.

On first setup, clone the `janice` branch and copy the environment template. If you already have the repo, switch to `janice` and keep your existing `docker.env`.

```bash
git clone --branch janice https://github.com/chuajanice/Offline-Classroom-Polling-System.git Pollify
cd Pollify
cp docker.env.example docker.env
```

Edit `docker.env` in the repository root. The addresses below are examples. Use your host's actual address and your own secrets.

| Setting | Value to use |
| --- | --- |
| `LAN_IP` | Address students open, such as `192.168.1.50`. Include the same IP in the classroom certificate. |
| `CLASSROOM_BIND_IP` | Add this setting for the override below. Use the same value as `LAN_IP` when the LAN IP is assigned to the Docker host. With WSL NAT, use the WSL IPv4 address instead. |
| `APP_PORT` | Classroom HTTPS port. The default is `3000`. |
| `MYSQL_ROOT_PASSWORD` / `MYSQL_PASSWORD` | Set distinct passwords on first setup. These variables initialize a new MySQL volume. |
| `DATABASE_URL` | Use `mysql://polling_app:<APP_PASSWORD>@db:3306/offline_polling_db` with the username, password, and database from your settings. Percent-encode special characters in the URL password. |

## 2. Bind the classroom port to one LAN address

`LAN_IP` controls the displayed URL. Set the Docker host binding separately. In the repository root, create a local file named `docker-compose.override.yml` and keep it out of Git. If you already have an override, merge this port mapping into it.

```yaml
services:
  app:
    ports: !override
      - "${CLASSROOM_BIND_IP:?Set CLASSROOM_BIND_IP in docker.env}:${APP_PORT:-3000}:3000"
```

Compose loads this override alongside `docker-compose.yml`. The override replaces the default port mappings. The classroom listens on the selected host IP. MySQL stays inside Compose by default. If you previously used a local override with a classroom port mapping for Admin on `3001`, remove that mapping. Ask school IT to limit inbound classroom traffic to the approved subnet at the school network firewall. Host IP binding selects the listening address. Source-network access is controlled by the firewall. See [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/), [Docker firewall behavior](https://docs.docker.com/engine/network/packet-filtering-firewalls/), and [Compose override rules](https://docs.docker.com/reference/compose-file/merge/#replace-value).

**Windows with Docker inside WSL.** With mirrored networking, set `CLASSROOM_BIND_IP` to the Windows school LAN IP if that IP appears inside Ubuntu. With WSL NAT, use `wsl hostname -I` in PowerShell to find the WSL IPv4 address. Set `CLASSROOM_BIND_IP` to that WSL IP and keep `LAN_IP` set to the Windows school IP. Run the following in an elevated PowerShell to forward the classroom port from the Windows school IP to WSL. Set the ports to `APP_PORT` if you changed it.

```powershell
$LanIp = '192.168.1.50' # Replace with the Windows school LAN IP
$WslIp = '172.24.64.10' # Replace with the WSL IPv4 address
netsh interface portproxy add v4tov4 listenaddress=$LanIp listenport=3000 connectaddress=$WslIp connectport=3000
netsh interface portproxy show v4tov4
```

If a previous Pollify rule listened on `0.0.0.0`, remove that rule so only the school IP is forwarded. Update the forwarding destination and `CLASSROOM_BIND_IP` if the WSL IP changes after a restart. For firewall and mirrored networking setup, see the [Windows and WSL guide](docs/DOCKER-SETUP.md#5-wsl-networking-and-windows-firewall) and [Microsoft's WSL networking reference](https://learn.microsoft.com/windows/wsl/networking).

## 3. Prepare the HTTPS certificates

Use a school-approved local CA. If the school uses mkcert, create the classroom certificate pair on the computer that manages that CA. The optional Admin commands prepare a second pair for the Windows console. Run these commands from the repository root. Replace the example IP with `LAN_IP`.

**Linux shell**

```bash
LAN_IP=192.168.1.50
mkdir -p certificates
mkcert -install
mkcert -cert-file certificates/pollify-cert.pem -key-file certificates/pollify-key.pem "$LAN_IP" localhost 127.0.0.1
mkcert -cert-file certificates/pollify-admin-cert.pem -key-file certificates/pollify-admin-key.pem localhost 127.0.0.1
mkcert -CAROOT
```

**Windows PowerShell**

If the repository lives inside WSL, run `wslpath -w "$PWD"` in Ubuntu and open the printed folder in PowerShell first.

```powershell
$LanIp = '192.168.1.50'
New-Item -ItemType Directory -Force certificates | Out-Null
mkcert -install
mkcert -cert-file certificates/pollify-cert.pem -key-file certificates/pollify-key.pem $LanIp localhost 127.0.0.1
mkcert -cert-file certificates/pollify-admin-cert.pem -key-file certificates/pollify-admin-key.pem localhost 127.0.0.1
mkcert -CAROOT
```

Docker mounts `pollify-cert.pem` and `pollify-key.pem` from `certificates/`. Windows Admin reads its own pair from `ADMIN_CERT_DIR`. On authorized instructor and student devices, install the **public `rootCA.pem`** from the directory printed by `mkcert -CAROOT` as a trusted root. Ask school IT to distribute it to managed devices. On an approved Windows device, it can be imported under **Trusted Root Certification Authorities** in `certmgr.msc`. Keep `rootCA-key.pem`, both server private keys, and `docker.env` private and out of Git. See the [mkcert trust instructions](https://github.com/FiloSottile/mkcert#installing-the-ca-on-other-systems).

## 4. Deploy or update locally

Start Docker on the school host. Check that `docker.env`, the LAN bind override, and the classroom HTTPS certificate pair are in place. Run the following from the repository root for the first deployment or after pulling a new version.

```bash
git switch janice
git pull --ff-only
docker compose --env-file docker.env config --quiet
python deploy.py
```

The deployment script runs the classroom and admin tests against disposable MySQL, builds the classroom image, and updates the classroom and MySQL containers. It removes the old Admin container on upgrade and keeps the existing database volume. The classroom container applies pending Prisma migrations before serving HTTPS.

Share **only the classroom URL** with students and instructors, for example `https://192.168.1.50:3000`. Start the private Admin console separately on Windows using [the batch launcher](#start-admin-on-windows-without-docker).

**Before class**, test from a second device on the school Wi-Fi. Confirm that the join page opens without a certificate warning and that a test student can join by code and submit. Try one timed attempt and one repeated Back or Home attempt, then confirm the saved scores in the instructor's results.

### Update only the Docker database

On the Docker host, pull the updated `janice` branch. Keep the existing `docker.env` and database volume. Run from the repository root:

```bash
git pull --ff-only
python deploy.py migrate
```

The command builds a temporary migration runner from the current checkout, starts MySQL if needed, and applies pending Prisma migrations. The classroom container can stay running or stopped. Back up the database before a production schema update and schedule any migration that requires a matching app release with that release. Use `python deploy.py` when classroom code also needs updating.

### Start the existing Docker stack

When the images have already been built and you are opening the same version for class, start Docker and run the following from the repository root. This uses the local images and also works when the internet is unavailable.

```bash
docker compose --env-file docker.env up -d --no-build --pull never --wait --wait-timeout 240
python deploy.py health
```

Once the services are healthy, open the classroom URL shared with your students. If you just pulled an update, use the deployment commands above to build and start that version.

## Start on a LAN IP without Docker

### Prepare the Windows preview

Install Git, Node.js with npm, and MySQL. Start MySQL and use a dedicated test database for the preview. In the repository root, copy `.env.example` to `.env` on first setup and set `DATABASE_URL` to that database. Keep an existing `.env` when updating. Prepare the classroom certificate pair from [step 3](#3-prepare-the-https-certificates) for the Wi-Fi IPv4 address you will use.

For the first build or after pulling changes, run these in PowerShell from the repository root. Continue only after each command succeeds.

```powershell
git switch janice
git pull --ff-only
Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
npm ci --include=dev
npx prisma migrate deploy
npm run db:generate
npm run build
```

| Command | What it applies |
| --- | --- |
| `npm ci --include=dev` | Installs the locked dependencies, including the tools Prisma and Tailwind need to build. |
| `npx prisma migrate deploy` | Applies pending migrations to the MySQL database named in the `Datasource` line. For parallel sessions, the migration is `20261208113000_allow_parallel_activity_sessions`. |
| `npm run db:generate` | Generates Prisma clients from the checked-out schema. |
| `npm run build` | Builds the app used by `npm start`. |

Use Prisma to apply checked-in migrations so it records them in the migration history. On Docker, the classroom container runs this step during startup. See [Prisma Migrate documentation](https://www.prisma.io/docs/cli/v7/migrate/deploy).

### Open a built Windows preview

Start Pollify on your Wi-Fi IPv4 address. Replace the example address with the one shown under your Wi-Fi adapter in `ipconfig`.

```powershell
$env:NODE_ENV = "production"
$env:CLASSROOM_BIND_IP = "192.168.254.115"
$env:PORT = "3005"
$env:POLLIFY_CERT_NAME = "pollify"
npm start
```

`CLASSROOM_BIND_IP` limits the classroom listener to that address. Open `https://192.168.254.115:3005` from devices on the approved LAN, including the host. Use the certificate prefix `pollify` for `pollify-cert.pem` and `pollify-key.pem`, or `pollifysnet` if that pair covers the current IP. Press Ctrl+C to stop. For subsequent starts with the same build, run only the second command block.

## Start Admin on Windows without Docker

Admin runs in its own Windows terminal, reads `apps/admin/.env`, and uses a dedicated local MySQL database. [Set up Windows Admin, local MySQL, and HTTPS](docs/admin/README.md#run-the-admin-console-on-windows).

From the repository root, run setup and local migrations once or after pulling updates. Then run the launcher whenever you need the admin console, or double-click `start-admin.bat`.

```powershell
.\start-admin.bat setup
.\start-admin.bat migrate-local
.\start-admin.bat
```

On the admin computer, open `https://localhost:3001/admin/login` with the launcher window open. The classroom app keeps its own startup command and LAN address.

## Sync instructor accounts between Windows and Docker

The Docker database holds the live instructor accounts. Windows Admin works from its own local copy. Run these commands when you want to transfer records or make queued edits live.

1. **Docker to Windows.** Run `.\start-admin.bat pull` in PowerShell on the Admin computer. It retrieves instructor account metadata over SSH and imports it into local MySQL.
2. **Windows to Docker.** After queuing edits in Admin, run `.\start-admin.bat export-changes <file.json>` in PowerShell. Transfer that file privately to the Docker host. From the repository on the Docker host, run `python3 deploy.py apply-admin-changes <file.json>`. This is the step that updates live instructor accounts.
3. **Confirm on Windows.** Run `.\start-admin.bat pull` again to refresh instructor statuses and clear acknowledged requests.

Use [the complete sync instructions](docs/admin/README.md#pull-edit-and-apply-instructor-changes) for SSH setup, file transfer, and retry behavior.

## Schedule activities

1. Create an activity and enter its opening time, closing time, and student limit. The session hours use Manila time. For an overnight session, enter the next morning's closing time. Set an **answering time limit** in minutes if each attempt should have its own timer.
2. Publish the activity and open **Schedule**. Drag its card onto a date, or select **Choose dates** and click or tap a day. Place the same card again for another group, or place a different activity in the same time slot. Enter an optional **Section name** before each placement to tell concurrent sessions apart.
3. Share the join code shown in the calendar once the session opens. Each placement keeps its own student list and results. The host must be running for the session to open automatically.

The student limit counts distinct students admitted to that session. A student whose access is restored keeps their original place. The answering timer starts when a student presses **Start activity**. Pollify auto-submits saved answers at the earlier of the student's timer or the scheduled closing time. For a 30-minute answering limit in a session that closes at 1:00 PM, a student who starts at 12:50 PM has 10 minutes.

Each calendar placement keeps the settings it had when scheduled. To change the timer for an existing upcoming placement, edit and republish the activity, then cancel and recreate that placement. Close a running session from its activity page.

## Review session history

Open **History** to find sessions that ended automatically or were closed by an instructor. Each calendar placement keeps its own record. **View record** shows its times, settings, participants and scores, submitted answers, questions, and PDFs. Closing a session saves the latest answers on file for each started attempt.

Use **Archive** to move an entry to **Archived sessions**. **Restore** returns it to **Closed sessions**. **Permanently delete** removes that archived session and its records after confirmation.

## 5. Useful commands and troubleshooting

| Command | Purpose |
| --- | --- |
| `python deploy.py test` | Run both automated test suites against disposable MySQL. |
| `python deploy.py health` | Check the running Docker database and classroom HTTPS. |
| `python deploy.py --skip-tests` | Update a checkout you already tested. Builds, migrations, and health checks still run. |
| `python docker.py status` | View container and health status. |
| `python docker.py logs` | Follow the container logs. Press Ctrl+C to stop following. |
| `python docker.py doctor` | Check the configured LAN IP, reachability, and certificate IP. |
| `docker compose --env-file docker.env port app 3000` | Show the classroom port binding. Confirm it uses the intended address. |
| `python docker.py down` | Stop the stack and keep its persistent volumes. |

- **Prisma `P2022` / missing column** — stop the native app and run `npx prisma migrate deploy` from the same PowerShell window. Verify that the `Datasource` database is the one Pollify uses. If Prisma reports no pending migrations, run `npx prisma migrate status` and check whether a shell `DATABASE_URL` or a Next.js environment file overrides the database setting. After the migration succeeds, restart the existing build or finish the build steps if they were still pending.
- **Missing `dotenv/config` or Tailwind build package** — in PowerShell run `Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue` and then `npm ci --include=dev`. Generate Prisma again and rebuild.
- **Certificate file missing** — set `POLLIFY_CERT_NAME` to the common filename prefix, such as `pollify` for `pollify-key.pem` and `pollify-cert.pem`.
- **Certificate warning** — confirm the URL's IP appears in the classroom certificate and the device trusts the same issuing root. Run `openssl x509 -in certificates/pollify-cert.pem -noout -dates -ext subjectAltName` to check the certificate.
- **Works on the host only** — check the classroom port binding, the approved firewall rules, and whether Wi-Fi client isolation blocks connections. If using WSL NAT, also check the Windows forwarding rule.
- **The host LAN IP changed** — update `LAN_IP` and the relevant bind or forwarding address, then reissue the classroom certificate using the same CA. For Docker, use `python docker.py down` followed by [the existing-stack startup command](#start-the-existing-docker-stack) so the containers mount the new files. For a Windows preview, stop the app and rerun [its startup commands](#open-a-built-windows-preview) with the new bind IP.
- **Deployment fails after an update** — use `python docker.py status` and `python docker.py logs` to check for a failed migration, certificate problem, or port conflict. Keep the persistent volumes while troubleshooting.

## Local development and administration

For native development, install dependencies in the repository root and `apps/admin`. Configure each app's environment and generate the Prisma clients using the [database setup](README-PHASE1.md) and [administrator guide](docs/admin/README.md). Run `npm run dev` for each app from its own directory. The classroom dev server listens on loopback at `https://localhost:3000`. Set `POLLIFY_CERT_NAME=pollify` in the launching shell to use the classroom pair shown above. The admin dev server reads its pair from `apps/admin/certificates/` or `ADMIN_CERT_DIR` and serves `https://localhost:3001/admin/login`.

See the [full Docker setup guide](docs/DOCKER-SETUP.md) for tool installation and troubleshooting, and the [administrator guide](docs/admin/README.md) for instructor accounts and audit logs.
