#!/usr/bin/env python3
"""Build, test, and update Pollify with Docker Compose."""

import argparse
import sys
from pathlib import Path
from uuid import uuid4

from docker import CERTIFICATES, ENV_FILE, ROOT, WAIT_TIMEOUT, check_docker_compose, migrate, run_compose, run_database_tool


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

    # Finish the build before Compose can replace a running container.
    print("Building the classroom image.", flush=True)
    result = run_compose(["build", "app"])
    if result != 0:
        return result

    print("Updating Pollify and waiting for migrations and service health.", flush=True)
    result = run_compose(["up", "-d", "--no-build", "--remove-orphans", "--wait", "--wait-timeout", WAIT_TIMEOUT])
    if result != 0:
        run_compose(["ps", "--all"])
        print("Deployment did not become healthy. Check the logs with python docker.py logs.", file=sys.stderr)
        return result
    result = health()
    if result == 0:
        print("Pollify deployment is healthy.", flush=True)
    return result


def export_instructors():
    sql = (ROOT / "docker" / "export-instructors.sql").read_text(encoding="utf-8")
    mysql = (
        'MYSQL_PWD="$MYSQL_PASSWORD" mysql --connect-timeout=5 -h 127.0.0.1 '
        '-u "$MYSQL_USER" "$MYSQL_DATABASE" --batch --raw --skip-column-names --default-character-set=utf8mb4'
    )
    return run_compose(["exec", "-T", "db", "sh", "-ec", mysql], input_text=sql)


def apply_admin_changes(path):
    try:
        changes = path.read_text(encoding="utf-8")
    except (OSError, UnicodeError) as error:
        print(f"Could not read the instructor change file: {error}", file=sys.stderr)
        return 1
    return run_database_tool(
        ["node", "--import", "tsx", "apps/admin/scripts/apply-instructor-changes.ts"],
        input_text=changes,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "command", nargs="?", default="deploy", choices=("deploy", "test", "health", "migrate", "export-instructors", "apply-admin-changes"),
        help="deploy (default), test, check health, migrate the schema, export instructor accounts, or apply an Admin change file",
    )
    parser.add_argument("change_file", nargs="?", type=Path, help="file exported from Windows Admin for apply-admin-changes")
    parser.add_argument("--skip-tests", action="store_true", help="skip only the pre-deploy test suites")
    args = parser.parse_args()
    if args.skip_tests and args.command != "deploy":
        parser.error("--skip-tests applies only to deployment")

    if args.command == "apply-admin-changes" and args.change_file is None:
        parser.error("apply-admin-changes requires an instructor change file")
    if args.command != "apply-admin-changes" and args.change_file is not None:
        parser.error("the change file applies only to apply-admin-changes")

    if not check_docker_compose():
        return 1
    if args.command == "test":
        return test()
    if args.command == "export-instructors":
        return export_instructors()
    if args.command == "apply-admin-changes":
        return apply_admin_changes(args.change_file)
    if args.command == "migrate":
        return migrate()
    if args.command == "health":
        return check_configuration() or health()
    return deploy(skip_tests=args.skip_tests)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        sys.exit(130)
