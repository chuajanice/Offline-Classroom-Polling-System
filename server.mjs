
import { createServer } from "node:https";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import next from "next";

const dev = process.argv.includes("--dev");
const hostname = dev ? "127.0.0.1" : "0.0.0.0";
const port = Number(process.env.PORT) || 3000;

const certificatesDirectory = join(process.cwd(), "certificates");

//balay janice
/*
const httpsOptions = {
  key: readFileSync(join(certificatesDirectory, "pollify-key.pem")),
  cert: readFileSync(join(certificatesDirectory, "pollify-cert.pem")),
};
*/

//skwelahan - janice (nb 2 -3 ip address: 192.168.1.202)

const httpsOptions = {
  key: readFileSync(join(certificatesDirectory, "pollifysnet-key.pem")),
  cert: readFileSync(join(certificatesDirectory, "pollifysnet-cert.pem")),
};


//duty sa brgy - janice (brgyhall ip address: 192.168.100.98)
/*
const httpsOptions = {
  key: readFileSync(join(certificatesDirectory, "pollifybrgy-key.pem")),
  cert: readFileSync(join(certificatesDirectory, "pollifybrgy-cert.pem")),
};
*/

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
