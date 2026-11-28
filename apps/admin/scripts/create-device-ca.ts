// One-time: creates the device certificate authority on this admin computer.
//   cd apps\admin ; npm run ca:create
// The passphrase is typed at a hidden prompt and is never stored. Keep it safe:
// losing it means the CA cannot be unlocked and must be recreated.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface, type Interface } from "node:readline";
import { createDeviceCa } from "../src/lib/device-ca";

// Read apps/admin/.env (same as the server) so DEVICE_CA_DIR matches the running app.
if (existsSync(resolve(process.cwd(), ".env")) && process.loadEnvFile) {
  process.loadEnvFile(resolve(process.cwd(), ".env"));
}
const DIR = resolve(process.cwd(), process.env.DEVICE_CA_DIR ?? "ca");

/** One terminal session, queued lines, no echo while a hidden prompt is active (same method as the admin seed). */
class HiddenPrompt {
  private rl: Interface | null = null;
  private readonly queue: string[] = [];
  private waiter: ((line: string) => void) | null = null;
  private hidden = false;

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
        const resolveLine = this.waiter;
        this.waiter = null;
        resolveLine(line);
      } else {
        this.queue.push(line);
      }
    });
    this.rl = rl;
    return rl;
  }

  ask(question: string): Promise<string> {
    this.open();
    this.hidden = true;
    process.stdout.write(question);
    const finish = (line: string) => {
      this.hidden = false;
      process.stdout.write("\n");
      return line;
    };
    if (this.queue.length > 0) return Promise.resolve(finish(this.queue.shift() as string));
    return new Promise((resolveLine) => {
      this.waiter = (line) => resolveLine(finish(line));
    });
  }

  close(): void {
    this.rl?.close();
  }
}

async function main(): Promise<void> {
  const prompt = new HiddenPrompt();
  try {
    if (!process.stdin.isTTY) {
      console.error("Run this in an interactive PowerShell window so the passphrase is hidden.");
      process.exitCode = 1;
      return;
    }
    const first = await prompt.ask("Choose a CA passphrase (at least 16 characters): ");
    if (first.length < 16) {
      console.error("The passphrase must be at least 16 characters. Nothing was created.");
      process.exitCode = 1;
      return;
    }
    const second = await prompt.ask("Type the same passphrase again: ");
    if (second !== first) {
      console.error("The passphrases do not match. Nothing was created.");
      process.exitCode = 1;
      return;
    }
    await createDeviceCa(DIR, first);
    console.log(`Device CA created in ${DIR}`);
    console.log("Make sure apps\\admin\\.env has the same DEVICE_CA_DIR and DEVICE_CA_PASSPHRASE.");
  } finally {
    prompt.close();
  }
}

main().catch((error) => {
  console.error("CA creation failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
