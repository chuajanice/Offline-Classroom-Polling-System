import "dotenv/config";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { prisma } from "../src/lib/prisma";
import { exportInstructorChanges, importInstructorSnapshot } from "../src/services/instructor-sync.service";

const run = promisify(execFile);

async function main() {
  const [command, path] = process.argv.slice(2);
  if (command === "pull") {
    const target = process.env.POLLIFY_DOCKER_SSH_TARGET;
    const repo = process.env.POLLIFY_DOCKER_REPO_DIR;
    if (!target || !repo) {
      throw new Error("Set POLLIFY_DOCKER_SSH_TARGET and POLLIFY_DOCKER_REPO_DIR in apps/admin/.env.");
    }

    // OpenSSH executes the last argument in the remote shell.
    const remotePath = "'" + repo.replaceAll("'", "'\"'\"'") + "'";
    const { stdout } = await run("ssh", [
      "-o", "BatchMode=yes", "--", target,
      `cd ${remotePath} && python3 deploy.py export-instructors`,
    ], { maxBuffer: 16 * 1024 * 1024 }).catch(() => {
      throw new Error("Docker export failed. Check your SSH key, repository path, database service, and migrations.");
    });

    const count = await importInstructorSnapshot(stdout);
    console.log(`Imported ${count} instructor accounts into local MySQL.`);
  } else if (command === "export" && path) {
    const count = await exportInstructorChanges(path);
    console.log(count
      ? `Exported ${count} pending instructor changes to ${path}.`
      : "No pending instructor changes to export.");
  } else {
    throw new Error("Use pull or export followed by a new file path.");
  }
}

main().catch((error: unknown) => {
  if (error instanceof Error && ["ZodError", "PrismaClientKnownRequestError", "PrismaClientInitializationError"].includes(error.name)) {
    console.error("Instructor sync failed. Check both databases, their migrations, and the export format.");
  } else {
    console.error(error instanceof Error ? error.message : "Instructor sync failed.");
  }
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
