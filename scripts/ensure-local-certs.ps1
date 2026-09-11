<#
.SYNOPSIS
    Ensure trusted, current local HTTPS certificates for native Windows and Docker.
.DESCRIPTION
    Uses mkcert's persistent per-user CA outside the checkout. Reuses a valid
    leaf, renews it within 30 days of expiry, and synchronizes the backend copy.
    Called automatically by dev-local.ps1; also safe to run on its own.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$RepoRoot = Split-Path -Parent $PSScriptRoot
$CertDir = Join-Path $RepoRoot 'certs'
$BeCertDir = Join-Path $RepoRoot 'app\packages\be\certs'

foreach ($command in @('bun', 'mkcert')) {
    if (-not (Get-Command $command -ErrorAction SilentlyContinue)) {
        throw "$command is not on PATH. Install Bun and mkcert (choco install mkcert), then reopen the terminal."
    }
}

$ProjectName = 'pipesmith'
$EnvPath = Join-Path $RepoRoot '.env'
if (Test-Path -LiteralPath $EnvPath) {
    foreach ($line in Get-Content -LiteralPath $EnvPath) {
        if ($line -match '^\s*PROJECT_NAME\s*=\s*([^#]+)') {
            $ProjectName = $Matches[1].Trim().Trim('"', "'")
            break
        }
    }
}
if ($ProjectName -notmatch '^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$') {
    throw 'PROJECT_NAME must be a valid DNS label (letters, digits, and internal hyphens).'
}
$Hostname = "$ProjectName.localhost"

# mkcert owns the CA and its private key outside this repository. Limit trust
# installation to Windows, avoiding unrelated Java trust stores.
$PreviousTrustStores = $env:TRUST_STORES
try {
    $env:TRUST_STORES = 'system'
    & mkcert -install
    if ($LASTEXITCODE -ne 0) { throw 'mkcert could not install the local CA into Windows trust.' }
} finally {
    $env:TRUST_STORES = $PreviousTrustStores
}
$CaRoot = (& mkcert -CAROOT | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or -not $CaRoot) { throw 'Cannot locate the mkcert CA.' }
$CaPem = Join-Path $CaRoot 'rootCA.pem'
$Ca = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($CaPem)
try {
    if ($Ca.NotBefore -gt (Get-Date) -or $Ca.NotAfter -le (Get-Date).AddDays(30)) {
        throw 'The mkcert CA is expired or nearing expiry. Renew the mkcert CA before starting HTTPS.'
    }
    $Trusted = $false
    foreach ($location in @('CurrentUser', 'LocalMachine')) {
        $store = New-Object System.Security.Cryptography.X509Certificates.X509Store('Root', $location)
        try {
            $store.Open([System.Security.Cryptography.X509Certificates.OpenFlags]::ReadOnly)
            if ($store.Certificates.Find('FindByThumbprint', $Ca.Thumbprint, $false).Count -gt 0) {
                $Trusted = $true
            }
        } finally {
            $store.Close()
        }
    }
    if (-not $Trusted) { throw 'The mkcert CA is still absent from Windows trusted roots.' }
} finally {
    $Ca.Dispose()
}

New-Item -ItemType Directory -Force -Path $CertDir, $BeCertDir | Out-Null
$CertPem = Join-Path $CertDir 'cert.pem'
$KeyPem = Join-Path $CertDir 'key.pem'
$Checker = Join-Path $PSScriptRoot 'check-local-certs.ts'
& bun $Checker $CertPem $KeyPem $CaPem $Hostname
if ($LASTEXITCODE -ne 0) {
    Write-Host "    Issuing local TLS certificate for $Hostname" -ForegroundColor Cyan
    $TempCert = Join-Path $CertDir "cert.$([guid]::NewGuid()).tmp"
    $TempKey = Join-Path $CertDir "key.$([guid]::NewGuid()).tmp"
    try {
        & mkcert -cert-file $TempCert -key-file $TempKey $Hostname "*.$Hostname" localhost 127.0.0.1 ::1
        if ($LASTEXITCODE -ne 0) { throw 'mkcert certificate generation failed.' }
        & bun $Checker $TempCert $TempKey $CaPem $Hostname
        if ($LASTEXITCODE -ne 0) { throw 'Generated certificate failed validation; existing files were preserved.' }
        Move-Item -LiteralPath $TempKey -Destination $KeyPem -Force
        Move-Item -LiteralPath $TempCert -Destination $CertPem -Force
    } finally {
        Remove-Item -LiteralPath $TempCert, $TempKey -Force -ErrorAction SilentlyContinue
    }
    Write-Host '    Certificate replaced. Restart any backend already running to load it.' -ForegroundColor Yellow
}

# Docker mounts certs/; native Bun reads app/packages/be/certs/. Copy the public
# CA for clients such as MCP, but never copy mkcert's root private key here.
Copy-Item -LiteralPath $CaPem -Destination (Join-Path $CertDir 'ca.pem') -Force
foreach ($name in @('cert.pem', 'key.pem', 'ca.pem')) {
    $source = Join-Path $CertDir $name
    $destination = Join-Path $BeCertDir $name
    Copy-Item -LiteralPath $source -Destination $destination -Force
}
Write-Host "    TLS ready: https://${Hostname}:3000 (Windows trusts the mkcert CA)" -ForegroundColor Green
