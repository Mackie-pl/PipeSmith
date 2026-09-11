import { X509Certificate, createPrivateKey } from "node:crypto";
import { readFileSync } from "node:fs";

// Exit nonzero for any condition that requires a new leaf certificate.
const [certPath, keyPath, caPath, hostname] = process.argv.slice(2);
try {
  const cert = new X509Certificate(readFileSync(certPath));
  const ca = new X509Certificate(readFileSync(caPath));
  const key = createPrivateKey(readFileSync(keyPath));
  const now = Date.now();
  const renewAfter = now + 30 * 24 * 60 * 60 * 1000;
  if (!ca.ca || Date.parse(ca.validFrom) > now || Date.parse(ca.validTo) <= renewAfter) {
    throw new Error("The mkcert CA is not valid for the next 30 days.");
  }
  if (Date.parse(cert.validFrom) > now || Date.parse(cert.validTo) <= renewAfter) {
    throw new Error("Certificate is expired, not yet valid, or due for renewal.");
  }
  if (!cert.verify(ca.publicKey) || !cert.checkPrivateKey(key)) {
    throw new Error("Certificate does not match the mkcert CA or private key.");
  }
  if (cert.ca || !cert.keyUsage?.includes("1.3.6.1.5.5.7.3.1")) {
    throw new Error("Certificate is not a TLS server leaf certificate.");
  }
  for (const name of [hostname, `probe.${hostname}`, "localhost"]) {
    if (!cert.checkHost(name, { subject: "never" })) {
      throw new Error(`Certificate is missing DNS coverage for ${name}.`);
    }
  }
  for (const ip of ["127.0.0.1", "::1"]) {
    if (!cert.checkIP(ip)) throw new Error(`Certificate is missing ${ip}.`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
