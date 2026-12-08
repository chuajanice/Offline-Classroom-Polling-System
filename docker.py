#!/usr/bin/env python3
"""Small helper for running Pollify with Docker Compose."""

import ipaddress
import re
import shutil
import socket
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / "docker.env"
CERTIFICATES = (
    ROOT / "certificates" / "pollify-key.pem",
    ROOT / "certificates" / "pollify-cert.pem",
)
WAIT_TIMEOUT = "240"

USAGE = """Usage: python3 docker.py <command>

Commands:
  up       Build and start Pollify
  down     Stop and remove the containers
  logs     Follow container logs
  status   Show container status
  migrate  Apply checked-in migrations to Docker MySQL
  reset    Remove containers and all data volumes
  doctor   Check LAN settings, connections, containers, and certificate
"""


def run_compose(arguments, *, options=None, input_text=None):
    """Run a Docker Compose command and report failures clearly."""
    if options is None:
        options = ["--env-file", str(ENV_FILE)]
    try:
        result = subprocess.run(["docker", "compose", *options, *arguments], cwd=ROOT, input=input_text, encoding="utf-8")
    except OSError as error:
        print(f"Could not run Docker Compose: {error}", file=sys.stderr)
        return 1
    if result.returncode != 0:
        print("Docker Compose command failed.", file=sys.stderr)
    return result.returncode


def show_lan_ip():
    """Print only LAN_IP from the env file, without exposing other settings."""
    try:
        lines = ENV_FILE.read_text(encoding="utf-8").splitlines()
    except OSError as error:
        print(f"Could not read {ENV_FILE.name}: {error}", file=sys.stderr)
        return 1

    for line in lines:
        key, separator, value = line.partition("=")
        if separator and key.strip() == "LAN_IP":
            print(f"LAN_IP: {value.strip().strip(chr(34)).strip(chr(39))}")
            return 0

    print(f"LAN_IP is not set in {ENV_FILE.name}.", file=sys.stderr)
    return 1


def check_docker_compose():
    """Check that Docker and its Compose plugin are available."""
    if shutil.which("docker") is None:
        print("Docker was not found. Install Docker and try again.", file=sys.stderr)
        return False

    try:
        result = subprocess.run(
            ["docker", "compose", "version"],
            cwd=ROOT,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except OSError:
        result = None

    if result is None or result.returncode != 0:
        print("Docker Compose was not found. Install the Docker Compose plugin.", file=sys.stderr)
        return False
    return True


def up():
    if not check_docker_compose():
        return 1

    if not ENV_FILE.is_file():
        print(
            "docker.env is missing. Copy docker.env.example to docker.env, "
            "then set its values.",
            file=sys.stderr,
        )
        return 1

    if show_lan_ip() != 0:
        return 1

    for certificate in CERTIFICATES:
        if not certificate.is_file():
            print(f"Warning: certificate file is missing: {certificate.relative_to(ROOT)}", file=sys.stderr)

    # entrypoint.sh applies Prisma migrations when the app container starts.
    return run_compose(["up", "-d", "--build", "--remove-orphans"])


def run_database_tool(command, *, input_text=None):
    """Run a one-off command without starting or replacing the classroom container."""
    if not ENV_FILE.is_file():
        print("Copy docker.env.example to docker.env and configure it first.", file=sys.stderr)
        return 1

    result = run_compose(["build", "database-tools"])
    if result:
        return result

    result = run_compose(["up", "-d", "--no-recreate", "--wait", "--wait-timeout", WAIT_TIMEOUT, "db"])
    if result:
        return result

    return run_compose(
        ["run", "--rm", "--no-deps", "-T", "database-tools", *command],
        input_text=input_text,
    )


def migrate():
    """Apply pending Prisma migrations from the current checkout."""
    return run_database_tool(["./node_modules/.bin/prisma", "migrate", "deploy"])


def read_docker_env():
    """Read only the LAN_IP and port settings needed by doctor."""
    settings = {}
    try:
        lines = ENV_FILE.read_text(encoding="utf-8").splitlines()
    except OSError as error:
        print(f"Could not read {ENV_FILE.name}: {error}", file=sys.stderr)
        return None

    for line in lines:
        key, separator, value = line.partition("=")
        key = key.strip()
        if separator and key in ("LAN_IP", "PORT", "APP_PORT"):
            settings[key] = value.strip().strip('"').strip("'")
    return settings


def check_tcp_connection(label, host, port):
    """Try a short TCP connection and report whether it worked."""
    try:
        with socket.create_connection((host, port), timeout=2.5):
            print(f"{label}: reachable on port {port}.")
    except OSError:
        print(f"{label}: not reachable on port {port}.")


def check_container_status():
    """Show Compose status when Docker and Compose are available."""
    docker = shutil.which("docker")
    if docker is None:
        print("Docker is not installed or not on PATH; skipping container status.")
        return

    try:
        available = subprocess.run(
            [docker, "compose", "version"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=3,
        )
    except (OSError, subprocess.TimeoutExpired):
        available = None

    if available is None or available.returncode != 0:
        print("Docker Compose is unavailable; skipping container status.")
        return

    print("Container status (docker compose ps):")
    try:
        result = subprocess.run([docker, "compose", "--env-file", str(ENV_FILE), "ps"], cwd=ROOT, timeout=5)
        if result.returncode != 0:
            print("Could not read container status.")
    except (OSError, subprocess.TimeoutExpired):
        print("Could not read container status (command failed or timed out).")


def check_certificate_san(lan_ip):
    """Check the certificate SAN with OpenSSL, when available."""
    openssl = shutil.which("openssl")
    if openssl is None:
        print("Certificate SAN check skipped (OpenSSL is not installed).")
        return

    certificate = ROOT / "certificates" / "pollify-cert.pem"
    if not certificate.is_file():
        print("Certificate SAN check skipped (pollify-cert.pem is missing).")
        return

    try:
        result = subprocess.run(
            [openssl, "x509", "-in", str(certificate), "-noout", "-ext", "subjectAltName"],
            capture_output=True,
            text=True,
            timeout=3,
        )
    except (OSError, subprocess.TimeoutExpired):
        print("Certificate SAN check could not be completed.")
        return

    if result.returncode != 0:
        print("Certificate SAN check could not be completed.")
        return

    # Compare parsed IP SAN entries so a partial text match cannot pass.
    san_ips = re.findall(r"IP Address:\s*([0-9.]+)", result.stdout)
    if lan_ip in san_ips:
        print("Certificate SAN includes LAN_IP.")
    else:
        print("Warning: certificate SAN does not include LAN_IP.")


def doctor():
    """Run read-only checks for LAN reachability and Docker setup."""
    settings = read_docker_env()
    lan_ip = None
    if settings is None:
        print("LAN_IP check skipped because docker.env could not be read.")
    else:
        raw_ip = settings.get("LAN_IP", "")
        try:
            lan_ip = str(ipaddress.IPv4Address(raw_ip))
            print("LAN_IP is a valid IPv4 address.")
        except ipaddress.AddressValueError:
            print("LAN_IP is missing or is not a valid IPv4 address.")

    # WSL networking may keep the service reachable only through WSL's IP.
    try:
        version = Path("/proc/version").read_text(encoding="utf-8").lower()
    except OSError:
        version = ""
    if "microsoft" in version or "wsl" in version:
        print(
            "WSL detected: the app may only be reachable through the WSL IP "
            "unless Windows uses mirrored networking or forwards the port."
        )

    raw_port = settings.get("APP_PORT", settings.get("PORT", "")) if settings is not None else ""
    try:
        port = int(raw_port) if raw_port else 3000
        if not 1 <= port <= 65535:
            raise ValueError
    except ValueError:
        print("APP_PORT in docker.env is invalid; connection checks skipped.")
        port = None

    if port is not None:
        if lan_ip is not None:
            check_tcp_connection("Configured LAN address", lan_ip, port)
        else:
            print("Configured LAN address: check skipped because LAN_IP is invalid.")
        check_tcp_connection("Localhost", "127.0.0.1", port)

    check_container_status()
    if lan_ip is not None:
        check_certificate_san(lan_ip)
    else:
        print("Certificate SAN check skipped because LAN_IP is invalid.")
    return 0


def main(arguments):
    if not arguments or arguments == ["--help"]:
        print(USAGE, end="")
        return 0

    if len(arguments) != 1 or arguments[0].startswith("-"):
        print(USAGE, end="", file=sys.stderr)
        return 2

    command = arguments[0]
    if command == "up":
        return up()
    if command == "down":
        return run_compose(["down"])
    if command == "logs":
        return run_compose(["logs", "-f"])
    if command == "status":
        return run_compose(["ps"])
    if command == "migrate":
        return migrate() if check_docker_compose() else 1
    if command == "doctor":
        return doctor()
    if command == "reset":
        try:
            answer = input("This deletes the database volume. Type YES to continue: ")
        except (EOFError, KeyboardInterrupt):
            print("Reset cancelled.")
            return 1
        if answer != "YES":
            print("Reset cancelled.")
            return 1
        return run_compose(["down", "-v"])

    print(f"Unknown command: {command}\n", file=sys.stderr)
    print(USAGE, end="", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
