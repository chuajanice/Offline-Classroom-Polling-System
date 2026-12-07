import assert from "node:assert/strict";
import { test } from "node:test";
import "reflect-metadata";
import { Pkcs10CertificateRequest } from "@peculiar/x509";
import { createKeyAndRequest } from "../../src/lib/device-identity";

test("device enrollment creates a signed CSR for a non-exportable browser key", async () => {
  const identifier = "e4d3f038-3c63-4ca3-817b-ae969839a408";
  const first = await createKeyAndRequest(identifier);
  const other = await createKeyAndRequest(identifier);
  const request = new Pkcs10CertificateRequest(first.csrPem);
  const algorithm = { name: "ECDSA", hash: "SHA-256" };
  const key = await request.publicKey.export({ name: "ECDSA", namedCurve: "P-256" }, ["verify"]);
  const challenge = crypto.getRandomValues(new Uint8Array(32));

  assert.deepEqual(request.subjectName.getField("CN"), [identifier]);
  assert.equal(await request.verify(), true);
  assert.equal(first.privateKey.extractable, false);
  await assert.rejects(crypto.subtle.exportKey("pkcs8", first.privateKey), { name: "InvalidAccessError" });
  assert.equal(await crypto.subtle.verify(algorithm, key, await crypto.subtle.sign(algorithm, first.privateKey, challenge), challenge), true);
  assert.equal(await crypto.subtle.verify(algorithm, key, await crypto.subtle.sign(algorithm, other.privateKey, challenge), challenge), false);
});
