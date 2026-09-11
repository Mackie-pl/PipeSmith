#!/bin/bash
# Generate a local CA + leaf certificate for ${PROJECT_NAME}.localhost.
# Re-run this whenever the cert expires or PROJECT_NAME changes.
set -euo pipefail

# Native Windows uses the same persistent CA and trust repair as dev-local.ps1.
# Do not overwrite its certificates with the legacy repository-local CA.
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*)
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    exec powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(cygpath -w "$SCRIPT_DIR/ensure-local-certs.ps1")"
    ;;
esac

# Git Bash / MSYS2 rewrites any argument that looks like a Unix path into a
# Windows path before handing it to a native .exe. That turns openssl's
# -subj "/CN=host" into "C:/Program Files/Git/CN=host" and openssl rejects it.
# These two variables disable that conversion (the first is Git for Windows,
# the second is MSYS2). They are harmless on Linux and macOS.
export MSYS_NO_PATHCONV=1
export MSYS2_ARG_CONV_EXCL='*'

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PROJECT_NAME="$(grep -E '^[[:space:]]*PROJECT_NAME[[:space:]]*=' .env | head -1 | cut -d= -f2- | tr -d '[:space:]')"
PROJECT_NAME="${PROJECT_NAME:-pipesmith}"

HOST="${PROJECT_NAME}.localhost"
CERT_DIR="$ROOT_DIR/certs"
DAYS_LEAF=825   # max accepted by Chrome/Safari for leaf certs
DAYS_CA=3650

mkdir -p "$CERT_DIR"
cd "$CERT_DIR"

cat > openssl.cnf <<EOF
[req]
req_extensions = v3_req
distinguished_name = req_distinguished_name
[req_distinguished_name]
[ v3_req ]
basicConstraints = CA:FALSE
keyUsage = nonRepudiation, digitalSignature, keyEncipherment
extendedKeyUsage = clientAuth, serverAuth
subjectAltName = @alt_names
[ alt_names ]
DNS.1 = ${HOST}
DNS.2 = *.${HOST}
DNS.3 = localhost
IP.1 = 127.0.0.1
IP.2 = ::1
EOF

# --- CA (reuse if present and still valid, otherwise create) ---
if [ -f ca.pem ] && [ ! -f ca-key.pem ]; then
  echo "ERROR: CA private key is not in this checkout. If initialized with mkcert on Windows, run scripts/ensure-local-certs.ps1 from Windows." >&2
  exit 1
fi
NEED_CA=0
if [ ! -f ca-key.pem ] || [ ! -f ca.pem ]; then
  NEED_CA=1
elif ! openssl x509 -in ca.pem -noout -checkend 2592000 >/dev/null 2>&1; then
  echo "Existing CA is expired or expires within 30 days - regenerating."
  NEED_CA=1
fi

if [ "$NEED_CA" -eq 1 ]; then
  echo "Generating new CA..."
  openssl genrsa -out ca-key.pem 2048
  openssl req -x509 -new -nodes -key ca-key.pem -sha256 -days "$DAYS_CA" \
    -subj "/CN=${PROJECT_NAME}-local-ca" -out ca.pem
  # reset the serial file for the new CA (overwrite rather than delete:
  # the file may sit on a mount that disallows unlink)
  printf '01\n' > ca.srl || true
else
  echo "Reusing existing CA (ca.pem)."
fi

# A checkout may have been initialized by Windows/mkcert. Never sign a leaf
# using a stale repository CA key and a different CA certificate.
ca_cert_mod="$(openssl x509 -noout -modulus -in ca.pem | openssl md5)"
ca_key_mod="$(openssl rsa -noout -modulus -in ca-key.pem | openssl md5)"
if [ "$ca_cert_mod" != "$ca_key_mod" ]; then
  echo "ERROR: CA belongs to a different generator. For a Windows checkout, run scripts/ensure-local-certs.ps1 from Windows." >&2
  exit 1
fi

# --- Leaf ---
# Build into temporary files and only move them into place once signing has
# succeeded. Writing key.pem directly means a failure part-way through leaves a
# key that does not match the existing cert, and TLS then fails with a confusing
# handshake error rather than an obvious "certificate generation failed".
echo "Generating leaf certificate for ${HOST}..."
openssl genrsa -out key.pem.tmp 2048
openssl req -new -key key.pem.tmp -out key.csr.tmp \
  -subj "/CN=${HOST}" -config openssl.cnf

openssl x509 -req -in key.csr.tmp -CA ca.pem -CAkey ca-key.pem -CAcreateserial \
  -out cert.pem.tmp -days "$DAYS_LEAF" -sha256 \
  -extfile openssl.cnf -extensions v3_req

# Refuse to install a mismatched pair.
cert_mod="$(openssl x509 -noout -modulus -in cert.pem.tmp | openssl md5)"
key_mod="$(openssl rsa -noout -modulus -in key.pem.tmp | openssl md5)"
if [ "$cert_mod" != "$key_mod" ]; then
  echo "ERROR: generated cert and key do not match - refusing to install them." >&2
  exit 1
fi

mv -f key.pem.tmp key.pem
mv -f key.csr.tmp key.csr
mv -f cert.pem.tmp cert.pem

# Copy to the location the backend reads when run outside Docker
# (in Docker, ./certs is bind-mounted to /app/packages/be/certs).
BE_CERTS="$ROOT_DIR/app/packages/be/certs"
mkdir -p "$BE_CERTS"
cp cert.pem key.pem ca.pem "$BE_CERTS/"

echo
openssl x509 -in cert.pem -noout -subject -issuer -dates -ext subjectAltName
echo
echo "Done. Certs written to $CERT_DIR and $BE_CERTS"
echo "Trust ca.pem in your OS/browser to avoid the warning, or accept it once at https://${HOST}:3000/"
