import "reflect-metadata"; // required by @peculiar/x509 before it loads
// Device certificate authority (Phase 8). Server-only.
//
// - The CA private key is stored ENCRYPTED on the admin computer (AES-256-GCM,
//   key derived from a passphrase with scrypt). The file lives outside the repository.
// - The key is decrypted only in memory, once per server start, and never sent
//   to a browser, logged, or stored in the database.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";
import * as x509 from "@peculiar/x509";
import { AppError } from "./errors";

export const CA_CERT_FILE = "device-ca-cert.pem";
export const CA_KEY_FILE = "device-ca.key.enc";
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, keyLength: 32 };
const CA_LIFETIME_YEARS = 10;
export const DEVICE_CERT_LIFETIME_DAYS = 365;

type Envelope = { v: 1; salt: string; iv: string; tag: string; data: string };

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, SCRYPT.keyLength, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024 });
}

export function encryptKeyMaterial(plain: Buffer, passphrase: string): Envelope {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(passphrase, salt), iv);
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return {
    v: 1,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: data.toString("base64"),
  };
}

export function decryptKeyMaterial(envelope: Envelope, passphrase: string): Buffer {
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      deriveKey(passphrase, Buffer.from(envelope.salt, "base64")),
      Buffer.from(envelope.iv, "base64"),
    );
    decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(envelope.data, "base64")), decipher.final()]);
  } catch {
    // Wrong passphrase and tampering look the same, deliberately.
    throw new AppError(503, "CA_UNAVAILABLE", "The device certificate authority could not be unlocked.");
  }
}

/** Creates the CA once. Refuses to overwrite an existing CA, so a key is never silently replaced. */
export async function createDeviceCa(dir: string, passphrase: string, now: Date = new Date()): Promise<void> {
  if (existsSync(join(dir, CA_KEY_FILE)) || existsSync(join(dir, CA_CERT_FILE))) {
    throw new Error("A device CA already exists in this folder. It will not be replaced.");
  }
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pkcs8 = Buffer.from(await crypto.subtle.exportKey("pkcs8", keys.privateKey));
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: randomBytes(16).toString("hex"),
    name: "CN=Pollify Device CA, O=Pollify",
    notBefore: now,
    notAfter: new Date(now.getTime() + CA_LIFETIME_YEARS * 365 * 24 * 3600 * 1000),
    signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
    keys,
    extensions: [
      new x509.BasicConstraintsExtension(true, 0, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.keyCertSign | x509.KeyUsageFlags.cRLSign, true),
    ],
  });

  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, CA_CERT_FILE), cert.toString("pem"));
  const envelope = encryptKeyMaterial(pkcs8, passphrase);
  writeFileSync(join(dir, CA_KEY_FILE), JSON.stringify(envelope));
  try {
    chmodSync(join(dir, CA_KEY_FILE), 0o600);
  } catch {
    // Windows ignores POSIX modes; the file is still outside the repository.
  }
}

export type LoadedCa = { certificate: x509.X509Certificate; privateKey: CryptoKey };
let loaded: { dir: string; ca: LoadedCa } | null = null;

/** Unlocks the CA once per process. Throws 503 when the folder or passphrase is wrong. */
export async function loadDeviceCa(dir: string, passphrase: string | undefined): Promise<LoadedCa> {
  if (loaded && loaded.dir === dir) return loaded.ca;
  if (!passphrase) {
    throw new AppError(503, "CA_UNAVAILABLE", "The device certificate authority is locked. Set DEVICE_CA_PASSPHRASE to start it.");
  }
  const certPath = join(dir, CA_CERT_FILE);
  const keyPath = join(dir, CA_KEY_FILE);
  if (!existsSync(certPath) || !existsSync(keyPath)) {
    throw new AppError(503, "CA_UNAVAILABLE", "No device certificate authority found. Create one with: npm run ca:create");
  }
  const certificate = new x509.X509Certificate(readFileSync(certPath, "utf8"));
  const envelope = JSON.parse(readFileSync(keyPath, "utf8")) as Envelope;
  const pkcs8 = decryptKeyMaterial(envelope, passphrase);
  const privateKey = await crypto.subtle.importKey("pkcs8", new Uint8Array(pkcs8), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const ca = { certificate, privateKey };
  loaded = { dir, ca };
  return ca;
}

/** Signs a device certificate for the public key in a verified CSR. */
export async function signDeviceCertificate(args: {
  ca: LoadedCa;
  publicKey: CryptoKey;
  commonName: string;
  serialNumber: string;
  now?: Date;
}): Promise<x509.X509Certificate> {
  const now = args.now ?? new Date();
  return x509.X509CertificateGenerator.create({
    serialNumber: args.serialNumber,
    subject: `CN=${args.commonName}, O=Pollify Device`,
    issuer: args.ca.certificate.subject,
    notBefore: new Date(now.getTime() - 5 * 60 * 1000),
    notAfter: new Date(now.getTime() + DEVICE_CERT_LIFETIME_DAYS * 24 * 3600 * 1000),
    signingKey: args.ca.privateKey,
    publicKey: args.publicKey,
    signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
    extensions: [
      new x509.BasicConstraintsExtension(false, undefined, true),
      new x509.KeyUsagesExtension(x509.KeyUsageFlags.digitalSignature, true),
      new x509.ExtendedKeyUsageExtension([x509.ExtendedKeyUsage.clientAuth], false),
    ],
  });
}

export { x509 };
