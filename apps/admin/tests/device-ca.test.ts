import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { decryptKeyMaterial, encryptKeyMaterial } from "../src/lib/device-ca";
import { issueCertificateSchema, revokeCertificateSchema } from "../src/lib/validation";

test("the CA key round-trips through the passphrase envelope", () => {
  const secret = randomBytes(64);
  const envelope = encryptKeyMaterial(secret, "a-long-test-passphrase-123");
  assert.deepEqual(decryptKeyMaterial(envelope, "a-long-test-passphrase-123"), secret);
  // The stored form must not contain the plain key bytes.
  assert.equal(JSON.stringify(envelope).includes(secret.toString("base64")), false);
});

test("a wrong passphrase or a tampered envelope is refused without detail", () => {
  const envelope = encryptKeyMaterial(randomBytes(32), "a-long-test-passphrase-123");
  assert.throws(() => decryptKeyMaterial(envelope, "not-the-passphrase-xx"), (e: { status?: number }) => e.status === 503);
  const tampered = { ...envelope, data: Buffer.from("tampered").toString("base64") };
  assert.throws(() => decryptKeyMaterial(tampered, "a-long-test-passphrase-123"), (e: { status?: number }) => e.status === 503);
});

test("a signing request must be a complete PEM block", () => {
  assert.throws(() => issueCertificateSchema.parse({ csrPem: "just some text that is long enough to pass the length check here" }));
  assert.throws(() => issueCertificateSchema.parse({ csrPem: "" }));
});

test("revocation needs a real reason", () => {
  assert.throws(() => revokeCertificateSchema.parse({ reason: "no" }));
  assert.equal(revokeCertificateSchema.parse({ reason: "Device lost in transit" }).reason, "Device lost in transit");
});
