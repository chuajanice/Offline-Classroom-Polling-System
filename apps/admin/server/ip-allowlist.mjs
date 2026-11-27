// IP allowlist for the administrator application. Pure and dependency-free so
// it can be unit-tested with node:test.
//
// Accepts entries such as "192.168.1.50" (one address) or "192.168.1.0/24"
// (a subnet). Loopback (127.0.0.1 and ::1) is always allowed, so the admin
// computer can always reach its own server. IPv6 addresses other than loopback
// are not accepted in the list; add them in a later version if needed.

function ipv4ToInt(address) {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value >>> 0;
}

/** Turns "::ffff:192.168.1.5" (IPv4-mapped IPv6) into "192.168.1.5". */
export function normalizeRemoteAddress(address) {
  if (!address) return "";
  return address.startsWith("::ffff:") ? address.slice(7) : address;
}

/** Parses the comma-separated ADMIN_ALLOWED_IPS value. Throws on bad entries so mistakes fail at startup. */
export function parseAllowlist(value) {
  const rules = [{ network: ipv4ToInt("127.0.0.0"), prefix: 8 }]; // loopback, always allowed
  const entries = (value ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  for (const entry of entries) {
    const [address, prefixText] = entry.split("/");
    const network = ipv4ToInt(address);
    if (network === null) {
      throw new Error(`ADMIN_ALLOWED_IPS contains an invalid IPv4 address: "${entry}"`);
    }
    const prefix = prefixText === undefined ? 32 : Number(prefixText);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      throw new Error(`ADMIN_ALLOWED_IPS contains an invalid prefix length: "${entry}"`);
    }
    rules.push({ network, prefix });
  }
  return rules;
}

/** True when the client address matches at least one allowlist rule. */
export function isAllowedAddress(remoteAddress, rules) {
  const address = normalizeRemoteAddress(remoteAddress);
  if (address === "::1") return true;
  const value = ipv4ToInt(address);
  if (value === null) return false;
  return rules.some(({ network, prefix }) => {
    const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
    return (value & mask) >>> 0 === (network & mask) >>> 0;
  });
}
