
import { createServer } from "node:https";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import next from "next";

const dev = process.argv.includes("--dev");
const hostname = dev ? "127.0.0.1" : "0.0.0.0";
const port = Number(process.env.PORT) || 3000;

const certificatesDirectory = join(process.cwd(), "certificates");
// Compose selects the mounted pair. Local HTTPS keeps the school certificate by default.
const certificateName = process.env.POLLIFY_CERT_NAME || "pollifysnet";
const httpsOptions = {
  key: readFileSync(join(certificatesDirectory, `${certificateName}-key.pem`)),
  cert: readFileSync(join(certificatesDirectory, `${certificateName}-cert.pem`)),
};

process.env.POLLIFY_SESSION_SCHEDULER = "1";
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

async function startServer() {
  await app.prepare();

  createServer(httpsOptions, (req, res) => {
    // Trusted client address for enrollment throttling: taken from the real connection only.
    req.headers["x-pollify-client-ip"] = (req.socket.remoteAddress ?? "unknown").replace(/^::ffff:/, "");
    handle(req, res);
  }).listen(port, hostname, () => {
    console.log(`Pollify HTTPS server running at:`);
    console.log(`  Local: https://localhost:${port}`);
    if (!dev && process.env.LAN_IP) console.log(`  LAN:   https://${process.env.LAN_IP}:${port}`);
    console.log(`  Host:  https://pollify.home.arpa:${port}`);
    console.log(`  Bind:  ${hostname}:${port}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start Pollify HTTPS server:", error);
  process.exit(1);
});
