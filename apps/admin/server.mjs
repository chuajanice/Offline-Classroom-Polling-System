import { createServer } from "node:https";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import next from "next";

// Load apps/admin/.env without adding a dependency (Node 20.12+ / 22+).
if (existsSync(join(process.cwd(), ".env")) && process.loadEnvFile) {
  process.loadEnvFile(join(process.cwd(), ".env"));
}

const dev = process.argv.includes("--dev");
const hostname = "127.0.0.1";
const port = Number(process.env.PORT) || 3001;
const certificatesDirectory = resolve(process.cwd(), process.env.ADMIN_CERT_DIR ?? "certificates");

const httpsOptions = {
  key: readFileSync(join(certificatesDirectory, "pollify-admin-key.pem")),
  cert: readFileSync(join(certificatesDirectory, "pollify-admin-cert.pem")),
};

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

async function startServer() {
  await app.prepare();

  createServer(httpsOptions, (req, res) => {
    // The socket address is the trusted source for sign-in limits and audit logs.
    req.headers["x-pollify-client-ip"] = req.socket.remoteAddress;
    handle(req, res);
  }).listen(port, hostname, () => {
    console.log("Pollify ADMIN HTTPS server running at:");
    console.log(`  Local:   https://localhost:${port}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start Pollify admin server:", error.message);
  process.exit(1);
});
