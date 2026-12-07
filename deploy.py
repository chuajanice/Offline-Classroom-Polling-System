#!/usr/bin/env python3
"""Build, test, and update Pollify with Docker Compose."""

import argparse
import sys
from uuid import uuid4

from docker import CERTIFICATES, ENV_FILE, ROOT, check_docker_compose, run_compose


WAIT_TIMEOUT = "240"
DATABASE_PROBE = (
    'MYSQL_PWD="$MYSQL_PASSWORD" mysql --connect-timeout=3 -h 127.0.0.1 '
    '-u "$MYSQL_USER" "$MYSQL_DATABASE" -e "SELECT 1" >/dev/null'
)


def check_configuration(*, certificates=False):
    if not ENV_FILE.is_file():
        print("Copy docker.env.example to docker.env and configure it first.", file=sys.stderr)
        return 1
    if certificates:
        missing = [
            path.relative_to(ROOT) for path in CERTIFICATES
            if not path.is_file() or path.stat().st_size == 0
        ]
        if missing:
            for path in missing:
                print(f"Certificate or key file is missing or empty: {path}", file=sys.stderr)
            return 1
    return run_compose(["config", "--quiet"])


def test():
    """Run both app suites with a fresh MySQL instance in an isolated project."""
    options = ["-f", str(ROOT / "docker" / "compose.test.yml"), "-p", f"pollify-test-{uuid4().hex[:12]}"]
    print("Running classroom and admin tests with disposable MySQL.", flush=True)
    result = 1
    try:
        result = run_compose(["build", "test"], options=options)
        if result == 0:
            result = run_compose(["up", "-d", "--wait", "--wait-timeout", WAIT_TIMEOUT, "db"], options=options)
        if result == 0:
            result = run_compose(["run", "--rm", "--no-deps", "-T", "test"], options=options)
        if result != 0:
            run_compose(["ps", "--all"], options=options)
    finally:
        cleanup = run_compose(["down", "--volumes", "--rmi", "local"], options=options)
    return result or cleanup


def health():
    """Check the running services without changing data."""
    checks = (
        ("MySQL", ["exec", "-T", "db", "sh", "-ec", DATABASE_PROBE]),
        ("Classroom HTTPS", ["exec", "-T", "app", "node", "/app/docker/healthcheck.mjs", "app"]),
        ("Admin HTTPS and internal listener", ["exec", "-T", "admin", "node", "/app/docker/healthcheck.mjs", "admin"]),
    )
    failed = False
    for name, arguments in checks:
        result = run_compose(arguments)
        print(f"{name}: {'failed' if result else 'healthy'}", flush=True)
        failed = failed or result != 0
    status = run_compose(["ps", "--all"])
    return 1 if failed else status


def deploy(*, skip_tests=False):
    result = check_configuration(certificates=True)
    if result != 0:
        return result
    if not skip_tests:
        result = test()
        if result != 0:
            print("Pre-deploy tests failed. The running Pollify stack was not updated.", file=sys.stderr)
            return result

    # Finish both builds before Compose can replace any running container.
    print("Building the classroom and admin images.", flush=True)
    result = run_compose(["build", "app", "admin"])
    if result != 0:
        return result

    print("Updating Pollify and waiting for migrations and service health.", flush=True)
    result = run_compose(["up", "-d", "--no-build", "--wait", "--wait-timeout", WAIT_TIMEOUT])
    if result != 0:
        run_compose(["ps", "--all"])
        print("Deployment did not become healthy. Check the logs with python docker.py logs.", file=sys.stderr)
        return result
    result = health()
    if result == 0:
        print("Pollify deployment is healthy.", flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "command", nargs="?", default="deploy", choices=("deploy", "test", "health"),
        help="deploy the current checkout (default), run the isolated test suites, or check the running stack",
    )
    parser.add_argument("--skip-tests", action="store_true", help="skip only the pre-deploy test suites")
    args = parser.parse_args()
    if args.skip_tests and args.command != "deploy":
        parser.error("--skip-tests applies only to deployment")

    if not check_docker_compose():
        return 1
    if args.command == "test":
        return test()
    if args.command == "health":
        return check_configuration() or health()
    return deploy(skip_tests=args.skip_tests)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
