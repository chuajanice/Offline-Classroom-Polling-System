#!/usr/bin/env python3
"""Small helper for running Pollify with Docker Compose."""

import shutil
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent
ENV_FILE = ROOT / "docker.env"
CERTIFICATES = (
    ROOT / "certificates" / "pollify-key.pem",
    ROOT / "certificates" / "pollify-cert.pem",
)
APP_SERVICE = "app"

USAGE = """Usage: python3 docker.py <command>

Commands:
  up       Build and start Pollify
  down     Stop and remove the containers
  logs     Follow container logs
  status   Show container status
  migrate  Apply database migrations in the app container
  reset    Remove containers and database volume (deletes the database)
"""


def run_compose(arguments):
    """Run a Docker Compose command and report failures clearly."""
    try:
        result = subprocess.run(["docker", "compose", *arguments], cwd=ROOT)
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
    return run_compose(["up", "-d", "--build"])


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
        return run_compose(["exec", APP_SERVICE, "npx", "prisma", "migrate", "deploy"])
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
