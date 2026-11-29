// Browser side of device enrollment (Phase 8b).
// The private key is created with extractable = false. JavaScript can use it to sign,
// but can never read its bytes, so it cannot be copied out of this browser.
// It is stored in IndexedDB together with the certificate (public).
import "reflect-metadata";
import * as x509 from "@peculiar/x509";

const DB_NAME = "pollify-device";
const STORE = "identity";

export type StoredIdentity = {
  id: "identity";
  privateKey: CryptoKey;
  certificatePem: string;
  deviceIdentifier: string;
  label: string;
  enrolledAt: string;
};

export function canCreateDeviceKey(): boolean {
  return typeof window !== "undefined" && !!window.crypto?.subtle;
}

/** Creates the non-exportable key pair and a signing request whose name is the device identifier. */
export async function createKeyAndRequest(deviceIdentifier: string): Promise<{ privateKey: CryptoKey; csrPem: string }> {
  const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const request = await x509.Pkcs10CertificateRequestGenerator.create({
    name: `CN=${deviceIdentifier}`,
    keys,
    signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
  });
  return { privateKey: keys.privateKey, csrPem: request.toString("pem") };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveIdentity(identity: Omit<StoredIdentity, "id">): Promise<void> {
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ id: "identity", ...identity });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadIdentity(): Promise<StoredIdentity | null> {
  const db = await openDatabase();
  const identity = await new Promise<StoredIdentity | null>((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).get("identity");
    request.onsuccess = () => resolve((request.result as StoredIdentity | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return identity;
}
