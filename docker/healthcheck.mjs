import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

function check(request, port, path, expectedStatus, marker) {
  return new Promise((resolve, reject) => {
    const req = request({
      hostname: "127.0.0.1",
      port,
      path,
      // This probe is confined to container loopback and checks application readiness.
      // Browsers and LAN clients still validate the configured HTTPS certificate.
      rejectUnauthorized: false,
      signal: AbortSignal.timeout(3500),
    }, (response) => {
      if (response.statusCode !== expectedStatus) {
        response.resume();
        reject(new Error(`port ${port} ${path} returned HTTP ${response.statusCode}`));
        return;
      }

      // Next may stream an error page with status 200. Require the expected form
      // to be rendered and read the response to completion.
      if (!marker) {
        response.resume();
      } else {
        response.setEncoding("utf8");
      }
      let html = "";
      if (marker) response.on("data", (chunk) => { html += chunk; });
      response.on("end", () => {
        if (marker && !html.includes(marker)) {
          reject(new Error(`port ${port} ${path} did not render its expected page`));
        } else {
          resolve();
        }
      });
      response.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}

try {
  const service = process.argv[2];
  if (service === "app") {
    await check(httpsRequest, 3000, "/join", 200, 'id="sessionCode"');
  } else if (service === "admin") {
    await Promise.all([
      check(httpsRequest, 3001, "/admin/login", 200, 'id="password"'),
      check(httpRequest, 3002, "/", 404),
    ]);
  } else {
    throw new Error("Usage: node healthcheck.mjs app|admin");
  }
} catch (error) {
  console.error(`Pollify health check failed: ${error.message}`);
  process.exitCode = 1;
}
