// HTTPS server for the ADMINISTRATOR application.
//
// Every connection is checked against ADMIN_ALLOWED_IPS before Next.js sees it.
// Addresses that are not on the list receive "403 Forbidden" and nothing else.
import { createServer } from "node:https";
import { createServer as createHttpServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import next from "next";
import { isAllowedAddress, normalizeRemoteAddress, parseAllowlist } from "./server/ip-allowlist.mjs";

// Load apps/admin/.env without adding a dependency (Node 20.12+ / 22+).
if (existsSync(join(process.cwd(), ".env")) && process.loadEnvFile) {
  process.loadEnvFile(join(process.cwd(), ".env"));
}

const dev = process.argv.includes("--dev");
const hostname = dev ? "127.0.0.1" : "0.0.0.0";
const port = Number(process.env.PORT) || 3001;
const certificatesDirectory = resolve(process.cwd(), process.env.ADMIN_CERT_DIR ?? "certificates");

const allowlist = parseAllowlist(process.env.ADMIN_ALLOWED_IPS);

const httpsOptions = {
  key: readFileSync(join(certificatesDirectory, "pollify-admin-key.pem")),
  cert: readFileSync(join(certificatesDirectory, "pollify-admin-cert.pem")),
};

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

async function startServer() {
  await app.prepare();

  createServer(httpsOptions, (req, res) => {
    const remote = req.socket.remoteAddress;
    if (!isAllowedAddress(remote, allowlist)) {
      // Logged without the request path or any headers.
      console.warn(`[admin] blocked connection from ${remote ?? "unknown"}`);
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
      res.end("Forbidden");
      return;
    }
    // Overwrite anything the visitor sent: only these values are trusted by the app.
    req.headers["x-pollify-client-ip"] = normalizeRemoteAddress(remote);
    req.headers["x-pollify-internal"] = "0";
    handle(req, res);
  }).listen(port, hostname, () => {
    console.log("Pollify ADMIN HTTPS server running at:");
    console.log(`  Local:   https://localhost:${port}`);
    console.log(`  Allowed: ${process.env.ADMIN_ALLOWED_IPS || "loopback only"}`);
  });
}

// Loopback-only listener for calls from the classroom app on this computer (enrollment).
// It serves ONLY /api/internal/ paths and refuses any caller that is not on this computer.
const internalPort = Number(process.env.ADMIN_INTERNAL_PORT) || 3002;
function startInternalListener() {
  createHttpServer((req, res) => {
    const remote = normalizeRemoteAddress(req.socket.remoteAddress);
    const local = remote === "127.0.0.1" || remote === "::1";
    if (!local || !req.url?.startsWith("/api/internal/")) {
      res.writeHead(404, { "Cache-Control": "no-store" });
      res.end("Not found");
      return;
    }
    req.headers["x-pollify-internal"] = "1";
    handle(req, res);
  }).listen(internalPort, "127.0.0.1", () => {
    console.log(`  Internal (this computer only): http://127.0.0.1:${internalPort}`);
  });
}

startServer().then(startInternalListener).catch((error) => {
  console.error("Failed to start Pollify admin server:", error.message);
  process.exit(1);
});
