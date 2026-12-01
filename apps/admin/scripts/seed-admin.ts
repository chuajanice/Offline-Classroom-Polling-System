// One-time seed: creates the first System Administrator account.
//
//   npm run seed:admin          (run from apps/admin in PowerShell)
//
// - The password is typed at a hidden prompt. It is never accepted as a
//   command-line argument or environment variable, so it cannot end up in
//   shell history or logs.
// - Running it again does nothing if the account already exists. An existing
//   password is never overwritten.
import "dotenv/config";
import { createInterface, type Interface } from "node:readline";
import { hashPassword } from "../src/lib/auth";
import { prisma } from "../src/lib/prisma";
import { normalizeAdminEmail, normalizeFullName } from "../src/lib/normalize";
import { recordAudit } from "../src/services/audit-log.service";

const FULL_NAME = "System Administrator";
const EMAIL = "admin@pollify.local";
const MIN_PASSWORD_LENGTH = 12;

/**
 * One terminal session for all prompts. Lines are queued, so input that
 * arrives all at once is not lost between prompts. Typed characters are not
 * echoed while a hidden prompt is active.
 */
class HiddenPrompt {
  private rl: Interface | null = null;
  private readonly queue: string[] = [];
  private waiter: ((line: string) => void) | null = null;
  private hidden = false;

  /** Opens the terminal only when the first prompt is needed, so nothing is echoed earlier. */
  private open(): Interface {
    if (this.rl) return this.rl;
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const internal = rl as unknown as { _writeToOutput: (text: string) => void };
    const write = internal._writeToOutput.bind(rl);
    internal._writeToOutput = (text: string) => {
      if (!this.hidden) write(text);
    };
    rl.on("line", (line) => {
      if (this.waiter) {
        const resolve = this.waiter;
        this.waiter = null;
        resolve(line);
      } else {
        this.queue.push(line);
      }
    });
    this.rl = rl;
    return rl;
  }

  ask(question: string, hidden: boolean): Promise<string> {
    this.open();
    this.hidden = hidden;
    process.stdout.write(question);
    const finish = (line: string) => {
      this.hidden = false;
      process.stdout.write("\n");
      return line;
    };
    if (this.queue.length > 0) return Promise.resolve(finish(this.queue.shift() as string));
    return new Promise((resolve) => {
      this.waiter = (line) => resolve(finish(line));
    });
  }

  close(): void {
    this.rl?.close();
  }
}

async function main(): Promise<void> {
  const prompt = new HiddenPrompt();
  try {
    await run(prompt);
  } finally {
    prompt.close();
  }
}

async function run(prompt: HiddenPrompt): Promise<void> {
  if (!process.stdin.isTTY) {
    console.error("This script needs an interactive terminal so the password can be typed in hidden.");
    console.error("Run it from PowerShell:  cd apps\\admin  then  npm run seed:admin");
    process.exitCode = 1;
    return;
  }

  const email = normalizeAdminEmail(EMAIL);
  const existing = await prisma.systemAdministrator.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    console.log(`Administrator ${EMAIL} already exists. Nothing was changed.`);
    return;
  }

  console.log(`Creating the first System Administrator (${EMAIL}).`);
  const password = await prompt.ask("Enter a password (at least 12 characters): ", true);
  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(`The password must be at least ${MIN_PASSWORD_LENGTH} characters. Nothing was created.`);
    process.exitCode = 1;
    return;
  }
  const confirm = await prompt.ask("Type the same password again: ", true);
  if (confirm !== password) {
    console.error("The two passwords do not match. Nothing was created.");
    process.exitCode = 1;
    return;
  }

  const passwordHash = await hashPassword(password);
  try {
    const admin = await prisma.systemAdministrator.create({
      data: {
        fullName: normalizeFullName(FULL_NAME),
        email,
        passwordHash,
        isActive: true,
        mustChangePassword: false,
      },
      select: { id: true },
    });
    await recordAudit({
      actorRole: "ANONYMOUS",
      action: "ADMIN_SEED_CREATED",
      resourceType: "SystemAdministrator",
      resourceId: String(admin.id),
      description: "First administrator created by the seed script.",
    });
    console.log(`Created administrator ${EMAIL} (id ${admin.id}). You can now sign in at /admin/login.`);
  } catch (error) {
    const e = error as { code?: unknown };
    if (e?.code === "P2002") {
      console.log(`Administrator ${EMAIL} already exists. Nothing was changed.`);
      return;
    }
    throw error;
  }
}

main()
  .catch((error) => {
    const e = error as { name?: unknown; code?: unknown };
    console.error("Seed failed:", { name: e?.name, code: e?.code });
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
