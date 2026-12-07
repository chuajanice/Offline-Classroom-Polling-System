# Pollify Docker Setup for Windows and WSL

This guide helps a teammate run Pollify on a Windows laptop with Docker Engine inside Ubuntu on WSL 2. It also covers access from other devices on the same Wi-Fi network.

> Replace placeholders such as `<REPO_URL>`, `<your-username>`, `<LAN_IP>`, and `<WSL_IP>` before running a command. Never put a real password or private key in this document or in Git.

## Table of contents

1. [Overview](#1-overview)
2. [Prerequisites](#2-prerequisites)
3. [First-time setup](#3-first-time-setup)
4. [Daily use](#4-daily-use)
5. [WSL networking and Windows firewall](#5-wsl-networking-and-windows-firewall)
6. [Changing Wi-Fi networks](#6-changing-wi-fi-networks)
7. [Certificates](#7-certificates)
8. [Troubleshooting](#8-troubleshooting)
9. [Git safety](#9-git-safety)
10. [Deploying on the Linux server](#10-deploying-on-the-linux-server)
11. [Reading `doctor` output](#11-reading-doctor-output)
12. [Project timeline](#12-project-timeline)

> **Which terminal should I use?**
>
> - **Windows PowerShell:** Open Start, type **PowerShell**, and open it. Its prompt looks like `PS C:\...>`.
> - **PowerShell as Administrator:** Open Start, type **PowerShell**, right-click it, and choose **Run as administrator**. The prompt still looks like `PS C:\...>`, so check the window title for “Administrator”.
> - **Ubuntu (WSL):** Open Start, type **Ubuntu**, and open it; or type `wsl` in PowerShell. Its prompt looks like `user@host:...$`.
>
> Check the prompt before running a command. Windows PowerShell commands do not run in the Ubuntu shell, and Ubuntu commands do not run in PowerShell.

## 1. Overview

Docker Compose starts three services:

| Service | Purpose |
| --- | --- |
| `app` | Classroom app served over HTTPS on port 3000 by default. Applies the shared database migrations. |
| `admin` | Administrator console served over HTTPS on the Docker host at `https://localhost:3001` by default. |
| `db` | MySQL 8.4, with its data kept in the `dbdata` Docker volume. |

By default, Compose publishes port 3000 for the classroom and binds port 3001 to the Docker host’s loopback for the administrator. Deploy with `python deploy.py` and use `python3 docker.py <command>` for day-to-day container management from the repository root. Use `python3 deploy.py` on Linux or WSL if Python 3 is available as `python3`.

| File | What it does |
| --- | --- |
| `Dockerfile` | Builds the classroom and admin images from the shared Prisma schema. |
| `docker-compose.yml` | Runs both apps with MySQL and mounts the HTTPS certificates read-only. |
| `.dockerignore` | Keeps local dependencies, env files, certificates, and other files out of the image build context. |
| `docker.env.example` | Safe template of the settings the containers need. Copy it to `docker.env` and set your own values. |
| `docker.env` | Local Compose settings. Keep it private and out of Git. |
| `docker/entrypoint.sh` | Runs `npx prisma migrate deploy`, then starts `server.mjs`. |
| `deploy.py` | Validates the Docker configuration, runs the test suites, updates the stack, and verifies its health. |
| `docker/compose.test.yml` | Runs tests with a separate disposable MySQL instance and no published ports. |
| `docker.py` | Checks prerequisites and runs Compose commands. Its `doctor` command checks the LAN configuration. |

`server.mjs` reads `LAN_IP` only to print the LAN URL in its startup log. It listens on `0.0.0.0`, which means all container interfaces; `LAN_IP` does not choose the listen address. `docker.py` also uses `LAN_IP` for diagnostics: `up` prints it, and `doctor` validates it, tests a connection to it, and checks whether the certificate Subject Alternative Names (SANs) include it. Generate the HTTPS server certificates with mkcert during setup.

## 2. Prerequisites

Install or prepare these items before starting:

- Windows 11 with WSL 2 and an Ubuntu distribution.
- Docker Engine and the Docker Compose plugin installed **inside Ubuntu**. This setup uses Docker Engine in WSL, not Docker Desktop.
- Python 3 and Git available in Ubuntu.
- mkcert installed on **Windows**. Run it from Windows PowerShell, not Ubuntu.
- A trusted Wi-Fi network for LAN testing. You may need permission to change Windows firewall or network-profile settings.

When Ubuntu asks for a `sudo` password, enter the password for your Ubuntu user. It is not your Windows password. The password does not appear while you type.

### Install the tools

If a tool is already installed, you can skip its installation step. If a command fails, check the linked official instructions for the current Windows or Ubuntu version.

**Run in PowerShell as Administrator** to install WSL and Ubuntu. Restart Windows if prompted, then open Ubuntu from the Start menu and finish its first-time user setup. See [Microsoft's WSL installation guide](https://learn.microsoft.com/windows/wsl/install).

```powershell
wsl --install -d Ubuntu
```

**Run in Ubuntu (WSL)** to install Docker Engine and the Compose plugin from Docker's official apt repository. See [Docker Engine on Ubuntu](https://docs.docker.com/engine/install/ubuntu/) and [the Compose plugin instructions](https://docs.docker.com/compose/install/linux/) if any step fails or your Ubuntu release needs different instructions.

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
sudo tee /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: $(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}")
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo service docker start
docker --version
docker compose version
```

**Run in Ubuntu (WSL)** to install Python 3 and Git:

```bash
sudo apt-get update
sudo apt-get install -y python3 git
```

**Run in Windows PowerShell** to install mkcert. See the [official mkcert project](https://github.com/FiloSottile/mkcert) if the command fails or you need another installation method.

```powershell
winget install FiloSottile.mkcert
```

## 3. First-time setup

### 3.1 Clone the project in Ubuntu

Keeping the repository in Ubuntu's Linux home directory generally makes builds faster. A location under `/mnt/c/...` also works, but Docker builds can be slower there because files are on the Windows-mounted drive.

**Run in Ubuntu (WSL):**

```bash
mkdir -p ~/projects
cd ~/projects
git clone --branch combined "<REPO_URL>" Pollify
cd Pollify
```

### 3.2 Create your local env file

Copy the template, then edit `docker.env` in Ubuntu. Do not replace the template's variable names. Use your own strong passwords; keep the two MySQL passwords consistent with the values in `DATABASE_URL`.

**Run in Ubuntu (WSL):**

```bash
cp docker.env.example docker.env
nano docker.env
```

The variables are:

| Variable | Purpose |
| --- | --- |
| `MYSQL_ROOT_PASSWORD` | Password for the MySQL root account inside the database service. |
| `MYSQL_DATABASE` | Database created for Pollify. |
| `MYSQL_USER` | Database account used by Pollify. |
| `MYSQL_PASSWORD` | Password for the Pollify database account. |
| `DATABASE_URL` | Prisma connection URL. Its username, password, and database name must match the corresponding MySQL variables; use `db` as the host inside Compose. |
| `APP_PORT`, `ADMIN_PORT` | HTTPS ports on the Docker host. The defaults are 3000 for the classroom and 3001 for the admin console. |
| `ENROLLMENT_SHARED_SECRET` | Random 32-character minimum secret used by both apps for private enrollment requests. |
| `DEVICE_CA_PASSPHRASE` | Separate random passphrase of at least 16 characters used to encrypt the device signing key. |
| `LAN_IP` | The laptop's Wi-Fi IPv4 address. Find it with `ipconfig` in Windows PowerShell; use the IPv4 address under the Wi-Fi adapter. The app uses it in the startup message, and the manual certificate must include it. It does not set the server's bind address. |

Generate each secret separately with `openssl rand -hex 32`. Keep long-term backups of the CA passphrase and `device-ca` volume together in protected storage.

### 3.3 Create the HTTPS certificates

The certificate and private key must be named `pollify-cert.pem` and `pollify-key.pem` in the repository's `certificates/` folder. Create that folder first if it is absent.

**Run in Ubuntu (WSL), from the repository root:**

```bash
mkdir -p certificates
wslpath -w "$PWD"
```

The second command prints the Windows-visible path to the repository. Copy that path for the next step. If the repository is under `/mnt/c/...`, use its normal Windows path instead.

**Run in Windows PowerShell:**

```powershell
$Repo = '<WINDOWS_PATH_TO_REPOSITORY>'
mkcert -install
mkcert -cert-file "$Repo\certificates\pollify-cert.pem" -key-file "$Repo\certificates\pollify-key.pem" localhost 127.0.0.1 ::1 "<LAN_IP>"
```

Replace `<WINDOWS_PATH_TO_REPOSITORY>` with the path printed by `wslpath -w` and `<LAN_IP>` with the Wi-Fi IPv4 address you put in `docker.env`. If your WSL distribution is not named `Ubuntu`, use the matching distribution path printed by `wslpath`.

Run `mkcert -install` once on Windows to trust mkcert's local root certificate in Windows. Restart the browser after installing it. The generated certificate includes localhost and the addresses listed in the mkcert command. Re-run the generation command whenever the IP address changes or another address must be used to open the app.

#### Simpler option for a repository under `/mnt/c`

If the repository is under `/mnt/c/...`, open the project folder in File Explorer and open a PowerShell terminal there. In that terminal, use relative certificate paths:

**Run in Windows PowerShell, with the current folder set to the repository root:**

```powershell
mkcert -cert-file "certificates\pollify-cert.pem" -key-file "certificates\pollify-key.pem" localhost 127.0.0.1 ::1 "<LAN_IP>"
```

Replace `<LAN_IP>` with the Wi-Fi IPv4 address from `docker.env`. If you have not already run `mkcert -install` on Windows, run it once before generating the certificate. The mkcert command must run from the project folder so the relative paths point to `certificates/`.

Create a second HTTPS certificate for the admin console, using the same mkcert installation. In PowerShell at the repository root:

```powershell
mkcert -cert-file "certificates\pollify-admin-cert.pem" -key-file "certificates\pollify-admin-key.pem" localhost 127.0.0.1
```

If the repository lives inside WSL, prefix those paths with `$Repo\` as above. The admin HTTPS certificate is separate from the device CA used to sign enrollment certificates.

### 3.4 Start Docker and Pollify

**Run in Ubuntu (WSL):**

```bash
sudo service docker start
```

**Run in Ubuntu (WSL), from the repository root:**

```bash
python3 deploy.py
```

The command runs the classroom and admin test suites in a temporary test project, then builds the live images. During startup, the classroom entrypoint applies Prisma migrations. The command waits for MySQL, the classroom join page over HTTPS, and both admin listeners before reporting success. Existing database, device CA, and audit export volumes are kept.

MySQL and the classroom app should become healthy, and the admin service should be running. Initialize the admin account and device CA once:

```bash
docker compose --env-file docker.env exec admin npm run seed:admin
docker compose --env-file docker.env exec admin npm run ca:create
```

Sign in at `https://localhost:3001/admin/login` as `admin@pollify.local` with the password you entered. If Docker proxies the local connection from another IPv4 address and returns 403, inspect `docker compose --env-file docker.env logs admin` and add the trusted local proxy address to `ADMIN_ALLOWED_IPS`. For a remote Linux installation, reach the console over an SSH tunnel such as `ssh -L 3001:127.0.0.1:3001 user@server` and open the same localhost URL.

**Run in Ubuntu (WSL), from the repository root:**

```bash
python3 docker.py doctor
```

Success looks like: the `Localhost` check reports **reachable**.

The health checks run inside the containers. Open the classroom URL from a student device to confirm LAN reachability and that the device trusts your mkcert root.

### 3.5 Open Pollify

- On the same laptop, open `https://localhost:3000`.
- On another device on the same Wi-Fi, open `https://<LAN_IP>:3000` after configuring WSL networking and the firewall in [Section 5](#5-wsl-networking-and-windows-firewall).

Share the full **`https://`** classroom URL. The classroom and administrator browser ports accept TLS only. A direct plain-HTTP request receives no application response. Port 3002 is reserved for the private loopback enrollment listener and is not published by Compose.

Success looks like: the Pollify join page appears at `https://localhost:3000`.

## 4. Daily use

Run these commands from the repository root in Ubuntu (WSL):

| Command | What it does |
| --- | --- |
| `python deploy.py` | Tests and deploys the code in the current checkout. Pull the desired branch before running it. |
| `python deploy.py test` | Runs the classroom and admin suites against disposable MySQL. This command works without `docker.env` or local certificates. |
| `python deploy.py health` | Checks the current database, classroom HTTPS, admin HTTPS, and the internal admin listener. |
| `python deploy.py --skip-tests` | Deploys with configuration, build, migration, and service health checks. Use when you have already tested the current checkout. |
| `python3 docker.py up` | Builds and starts the services in the background. |
| `python3 docker.py down` | Stops and removes the containers and Compose network. It keeps the database volume. |
| `python3 docker.py logs` | Follows the container logs. Press Ctrl+C to stop following. |
| `python3 docker.py status` | Shows the Compose service status. |
| `python3 docker.py migrate` | Runs `npx prisma migrate deploy` in the `app` container. |
| `python3 docker.py reset` | Prompts for the exact word `YES`, then runs `docker compose down -v`. **This deletes the database, device CA, and audit export volumes.** |
| `python3 docker.py doctor` | Runs read-only LAN, WSL, container-status, and certificate checks. |

**Run in Ubuntu (WSL):**

```bash
python3 docker.py status
python3 docker.py logs
```

## 5. WSL networking and Windows firewall

With WSL 2's default NAT networking, Windows may forward localhost traffic into WSL, but that forwarding can fail. Other devices on Wi-Fi generally cannot route directly to the private WSL NAT address. The app binds to `0.0.0.0` inside its container, but Windows networking and firewall rules still affect how clients reach it.

Mirrored networking is available on Windows 11 version 22H2 or newer. Microsoft's WSL networking guide describes mirrored mode and the firewall rules needed for inbound traffic: [Accessing network applications with WSL](https://learn.microsoft.com/windows/wsl/networking). See also [Advanced settings in WSL](https://learn.microsoft.com/windows/wsl/wsl-config).

### Recommended: mirrored networking

Open the per-user `.wslconfig` file. Add the section below; if `[wsl2]` already exists, add only the `networkingMode` line under that section.

**Run in Windows PowerShell:**

```powershell
notepad "$env:USERPROFILE\.wslconfig"
```

**Add to `.wslconfig` (configuration, not a command):**

```ini
[wsl2]
networkingMode=mirrored
```

Restart WSL so it reads the setting.

**Run in Windows PowerShell:**

```powershell
wsl --shutdown
```

Set the Wi-Fi connection to Private only if it is a trusted network and your school policy allows it. First check the connection profile, then set its interface alias to Private. If the Wi-Fi interface has a different alias, replace `Wi-Fi` with the alias shown by the first command.

**Run in PowerShell as Administrator:**

```powershell
Get-NetConnectionProfile
Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private
```

Allow inbound TCP port 3000 in Windows Firewall. Recent WSL versions can also apply Hyper-V firewall filtering, so add a WSL Hyper-V firewall rule as shown below. Microsoft's WSL documentation describes this additional rule.

**Run in PowerShell as Administrator:**

```powershell
New-NetFirewallRule -DisplayName "Pollify HTTPS 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
New-NetFirewallHyperVRule -Name "Pollify3000" -DisplayName "Pollify HTTPS 3000 for WSL" -Direction Inbound -VMCreatorId '{40E0AC32-46A5-438A-A0B2-2B479E8F2E90}' -Protocol TCP -LocalPorts 3000
```

After WSL restarts, start Docker and Pollify again using the commands in [Section 3.4](#34-start-docker-and-pollify).

### Fallback: forward a Windows port to the WSL IP

Use this if mirrored networking is unavailable. The WSL IP can change after WSL restarts, so repeat the port-proxy command whenever it changes. Keep the Windows firewall rule for port 3000 as well.

**Run in Ubuntu (WSL):**

```bash
hostname -I
```

Use the WSL IPv4 address from the output as `<WSL_IP>`. Then create a Windows port proxy.

**Run in PowerShell as Administrator:**

```powershell
$WslIp = "<WSL_IP>"
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=3000 connectaddress=$WslIp connectport=3000
```

## 6. Changing Wi-Fi networks

When the laptop gets a different Wi-Fi IPv4 address:

1. Update `LAN_IP` in `docker.env` to the new Wi-Fi IPv4 address.
2. Regenerate the certificate with mkcert, including the new address in its SAN list. Keep the output filenames the same.
3. Restart the app so it loads the new certificate, then start the setup again.

**Run in Ubuntu (WSL), from the repository root:**

```bash
python3 docker.py down
python3 docker.py up
```

`down` keeps the database volume. If using the port-proxy fallback, also update its WSL IP when that IP has changed.

## 7. Certificates

mkcert creates a local HTTPS certificate and key; the certificate's Subject Alternative Name list must include every IP address or host name people will use, such as localhost and the current `<LAN_IP>`. A certificate made for an older Wi-Fi address will not match a new address.

To inspect the certificate SANs, run this in Ubuntu from the repository root. This command only reads the certificate:

**Run in Ubuntu (WSL):**

```bash
openssl x509 -in certificates/pollify-cert.pem -noout -ext subjectAltName
```

If a browser shows “Not secure” or strikes through HTTPS, check that the address is in the certificate SANs and that the mkcert root certificate is trusted on that device. On other devices, install the public mkcert root certificate (`rootCA.pem`) as a trusted root. `mkcert -CAROOT` shows where mkcert keeps its local CA files.

**Run in Windows PowerShell:**

```powershell
mkcert -CAROOT
```

Never share or commit `rootCA-key.pem` or `pollify-key.pem`. The root CA private key can issue certificates; the Pollify private key belongs only in the protected local `certificates/` directory.

## 8. Troubleshooting

| Problem | Likely cause | Fix |
| --- | --- | --- |
| `https://localhost:3000` opens another app, such as the schedule app. | Another process already owns port 3000 on Windows. | Find the PID, identify the process, and stop only the process you recognize as the conflict. `TIME_WAIT` entries with PID 0 are harmless leftovers. **Windows PowerShell:** `netstat -ano \| findstr :3000`, then `tasklist /FI "PID eq <PID>"`. After confirming the process, in **Windows PowerShell** set `$processIdToStop = Read-Host "PID to stop"`, then run `Stop-Process -Id $processIdToStop -Force`. |
| Pollify shows “Pollify is unavailable / Server offline” after opening the address. | The browser used HTTP, or an old service worker/site cache is showing its offline page. | Type the full `https://` address. In Chrome DevTools, open **Application**, clear site data, and unregister the service worker. |
| `ERR_CONNECTION_REFUSED` on localhost, although containers appear up. | Windows-to-WSL localhost forwarding may be broken. | **Ubuntu (WSL):** test with `curl -k -I https://localhost:3000`. If this succeeds, run `wsl --shutdown` in **Windows PowerShell**, then restart Docker and Pollify with the **Ubuntu (WSL)** commands in [Section 3.4](#34-start-docker-and-pollify). You can also test with the WSL IP. |
| `ERR_CONNECTION_TIMED_OUT` on the LAN IP. | Windows may be using a Public network profile, the inbound firewall rule may be missing, or the router may have client isolation enabled. | Follow [Section 5](#5-wsl-networking-and-windows-firewall). Testing your own laptop's LAN IP from that same laptop can time out even when other devices can connect; test from a phone on the same Wi-Fi. |
| HTTPS is stricken through or marked “Not secure” when using an IP. | The certificate SAN does not include the IP being used, or the device does not trust mkcert's root. The certificate may have been generated for an older IP. | Regenerate the certificate with all addresses you will use and install/trust the mkcert root on the client device. See [Section 7](#7-certificates). |
| `mkcert: command not found` in Ubuntu. | mkcert is installed on Windows, not Ubuntu. | Run `mkcert` in **Windows PowerShell**. Do not install a second mkcert copy with `apt`. |
| `sudo`, `/mnt/c/...`, or `python3` is not recognized. | An Ubuntu command was entered in PowerShell, or a Windows command was entered in Ubuntu. | `PS C:\...>` is a PowerShell prompt; `user@host:...$` is an Ubuntu prompt. To open Ubuntu, run `wsl` in **Windows PowerShell**. |
| `bad interpreter` or `exec format error` from `entrypoint.sh`. | The shell script has Windows CRLF line endings. | Convert it to Unix line endings in the Ubuntu repository. **Ubuntu (WSL):** `sed -i 's/\r$//' docker/entrypoint.sh`. |
| Docker reports permission denied. | Your Ubuntu user may not be in the `docker` group yet. | **Ubuntu (WSL):** `sudo usermod -aG docker $USER`. Close and reopen Ubuntu for the group change to take effect. |
| Containers are missing after reboot or `wsl --shutdown`. | The Docker service in Ubuntu is not running, or the containers have not been started again. | **Ubuntu (WSL):** `sudo service docker start`, then `python3 docker.py up`. |
| Builds are very slow under `/mnt/c/...`. | The repository is on the Windows-mounted filesystem. | Move or reclone it under the Ubuntu Linux home directory, such as `~/projects/`, then build there. |
| A certificate backup might be staged by Git. | `.gitignore` ignores `*.pem`, but a name ending in `.pem.bak` does not match that pattern. | As a precaution, remove certificate backup files from the repository before staging, or ask the project leader to add a matching ignore rule such as `*.bak`. Never commit certificate or key backups. |

## 9. Git safety

Before every commit, check what Git sees. Stage files by name rather than using `git add .`. `docker.env` and `*.pem` files are ignored by the repository, but always inspect the status because backup names such as `.pem.bak` may not be ignored.

**Run in Ubuntu (WSL):**

```bash
git status --short
git add docs/DOCKER-SETUP.md
git status --short
```

Only stage the documentation file in this example. Never commit `docker.env`, `certificates/*.pem`, `rootCA-key.pem`, `pollify-key.pem`, or any other private key.

## 10. Deploying on the Linux server

The Windows WSL, mirrored networking, and Windows firewall instructions do not apply on the Linux server. Docker publishes port 3000 directly on the server's network interfaces. The server firewall still needs to allow inbound TCP port 3000.

1. Install Docker Engine and the Docker Compose plugin on the server.
2. Copy `docker.env.example` to `docker.env`; set the server's fixed LAN IP and unique passwords. Keep `DATABASE_URL` consistent with the MySQL settings.
3. Generate both HTTPS certificate pairs as in [Section 3.3](#33-create-the-https-certificates). Include the fixed LAN IP in the classroom certificate.
4. Start Pollify from the repository root.
5. Initialize the administrator and device CA as in [Section 3.4](#34-start-docker-and-pollify). Allow inbound TCP port 3000 through the server firewall.

**Run in Ubuntu/Linux on the server:**

```bash
python3 deploy.py
sudo ufw allow 3000/tcp
```

Open `https://<LAN_IP>:3000` from a client that trusts the certificate's issuing root. Do not expose the private key or env file.

## 11. Reading `doctor` output

Run `python3 docker.py doctor` in Ubuntu (WSL). It is read-only: it does not start, stop, build, or recreate containers, and it does not edit files.

- **LAN_IP valid:** `LAN_IP` in `docker.env` parses as an IPv4 address. If invalid or missing, the LAN connection and SAN checks are skipped.
- **WSL detected:** the command found a Microsoft/WSL marker in `/proc/version`. The note explains that the app may be reachable only through WSL's IP unless mirrored networking or port forwarding is configured.
- **Configured LAN address / Localhost:** each TCP check uses the `APP_PORT` value from `docker.env`, or 3000 if `PORT` is absent. “Reachable” means the TCP connection succeeded from Ubuntu; it does not prove that another Wi-Fi device can reach the laptop.
- **Container status:** `docker compose ps` shows the current Compose services when Docker and Compose are available. If either is missing, the command prints a skip message and continues its other checks.
- **Certificate SAN:** when OpenSSL is available, `doctor` checks whether `pollify-cert.pem` lists `LAN_IP` as an IP SAN. A warning means the certificate needs to be regenerated with that address. If OpenSSL or the certificate is unavailable, the check is skipped or reported as incomplete.

## 12. Project timeline

This short timeline records the sequence supplied by the project team; some events are not represented in the repository files.

1. Docker files were added by the project leader or generated for the project.
2. `docker.py` was created to manage the Compose setup.
3. A port conflict was found when another app used port 3000.
4. WSL networking was diagnosed as a cause of Windows and LAN access problems.
5. The certificate was regenerated with mkcert.
6. Mirrored networking and firewall access were configured.
7. The `doctor` command was added to check LAN settings and reachability.
8. The setup was tested on a second Wi-Fi network.
