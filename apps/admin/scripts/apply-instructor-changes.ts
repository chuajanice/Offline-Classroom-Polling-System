import { stdin } from "node:process";
import { prisma } from "../src/lib/prisma";
import { applyInstructorChangeBundle } from "../src/services/apply-instructor-changes.service";

async function main() {
  stdin.setEncoding("utf8");
  let document = "";
  for await (const chunk of stdin) document += chunk;
  const { applied, alreadyProcessed, rejected } = await applyInstructorChangeBundle(JSON.parse(document));

  console.log(`Applied ${applied}. Already applied ${alreadyProcessed}. Rejected ${rejected.length}.`);
  for (const change of rejected) {
    console.error(`Instructor ${change.instructorId}: ${change.message}`);
  }
  if (rejected.length) process.exitCode = 1;
}

main().catch((error: unknown) => {
  // Input and Prisma errors may contain the transferred password hash.
  const message = error instanceof Error && error.message === "This change file belongs to a different Docker database."
    ? error.message
    : "Could not apply the instructor changes. Check the file, database connection, and migrations. Re-running the same file is safe.";
  console.error(message);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
