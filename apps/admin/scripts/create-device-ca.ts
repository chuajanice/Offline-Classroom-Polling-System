// One-time: creates the device certificate authority on this admin computer.
//   cd apps\admin ; npm run ca:create
// The passphrase is typed at a hidden prompt. It is never stored. Keep it safe:
// losing it means the CA cannot be unlocked and must be recreated.
import { createInterface } from "node:readline";
import { join } from "node:path";
import { createDeviceCa } from "../src/lib/device-ca";

const DIR = join(process.cwd(), process.env.DEVICE_CA_DIR ?? "ca");

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const internal = rl as unknown as { _writeToOutput: (t: string) => void };
    const write = internal._writeToOutput.bind(rl);
    let hidden = false;
    internal._writeToOutput = (text: string) => {
      if (!hidden) write(text);
    };
    process.stdout.write(question);
    hidden = true;
    rl.question("", (answer) => {
      process.stdout.write("\n");
      rl.close();
      resolve(answer);
    });
  });
}

async function main() {
  if (!process.stdin.isTTY) {
    console.error("Run this in an interactive PowerShell window so the passphrase is hidden.");
    process.exitCode = 1;
    return;
  }
  const first = await askHidden("Choose a CA passphrase (at least 16 characters): ");
  if (first.length < 16) {
    console.error("The passphrase must be at least 16 characters. Nothing was created.");
    process.exitCode = 1;
    return;
  }
  const second = await askHidden("Type the same passphrase again: ");
  if (second !== first) {
    console.error("The passphrases do not match. Nothing was created.");
    process.exitCode = 1;
    return;
  }
  await createDeviceCa(DIR, first);
  console.log(`Device CA created in ${DIR}`);
  console.log("Add DEVICE_CA_PASSPHRASE=... to apps\\admin\\.env (the same passphrase) before starting the admin app.");
}

main().catch((error) => {
  console.error("CA creation failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
