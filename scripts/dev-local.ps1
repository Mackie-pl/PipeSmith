<#
.SYNOPSIS
    Run the PipeSmith backend natively on Windows - no Docker, no WSL.

.DESCRIPTION
    Starts the portable PostgreSQL cluster (see scripts\pg-local.ps1), applies
    Prisma migrations, then runs the Elysia backend with Bun.

    First run:
        .\scripts\pg-local.ps1 init
        .\scripts\gen-certs.sh          # via Git Bash, if certs are missing/expired
        .\scripts\dev-local.ps1

    Afterwards just:
        .\scripts\dev-local.ps1

    Stop the database when you are done working:
        .\scripts\pg-local.ps1 stop

.PARAMETER SkipMigrate
    Skip `prisma migrate deploy` (faster restarts once the schema is settled).

.PARAMETER SkipDb
    Do not touch PostgreSQL - assume something is already listening.

.PARAMETER Trace
    Enable OpenTelemetry export to a collector on localhost:4318.
#>
[CmdletBinding()]
param(
    [switch]$SkipMigrate,
    [switch]$SkipDb,
    [switch]$Trace,
    [int]$Port = 5432
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BeDir    = Join-Path $RepoRoot 'app\packages\be'
$CertDir  = Join-Path $BeDir 'certs'

function Write-Step($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Write-Warn2($msg){ Write-Host "    $msg" -ForegroundColor Yellow }
function Write-Err2($msg) { Write-Host "    $msg" -ForegroundColor Red }

# --- Preflight -------------------------------------------------------------

if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
    Write-Err2 "Bun is not on PATH."
    Write-Host ""
    Write-Host "  Install it with either:" -ForegroundColor Yellow
    Write-Host "    winget install Oven-sh.Bun"
    Write-Host "    powershell -c `"irm bun.sh/install.ps1 | iex`""
    Write-Host ""
    Write-Host "  Then open a new terminal so PATH refreshes."
    exit 1
}
Write-Ok "bun $(bun --version)"

if (-not (Test-Path $BeDir)) { throw "Backend directory not found: $BeDir" }

# Certs - the backend serves HTTPS and will not boot without them.
$certPem = Join-Path $CertDir 'cert.pem'
$keyPem  = Join-Path $CertDir 'key.pem'
if (-not (Test-Path $certPem) -or -not (Test-Path $keyPem)) {
    Write-Err2 "TLS certificates missing in $CertDir"
    Write-Host ""
    Write-Host "  Generate them with Git Bash from the repo root:" -ForegroundColor Yellow
    Write-Host "    ./scripts/gen-certs.sh"
    exit 1
}
Write-Ok "TLS certificates present"

# --- Database --------------------------------------------------------------

if (-not $SkipDb) {
    Write-Step "Ensuring PostgreSQL is running"
    # $LASTEXITCODE is not meaningful after calling a .ps1 - pg-local.ps1 throws
    # on failure and $ErrorActionPreference='Stop' propagates it.
    & (Join-Path $PSScriptRoot 'pg-local.ps1') start -Port $Port
} else {
    Write-Warn2 "Skipping database startup (-SkipDb)"
}

# --- Environment -----------------------------------------------------------

Push-Location $BeDir
try {
    # be\.env already carries DATABASE_URL (localhost) and ENCRYPTION_KEY.
    # Bun loads it automatically; real environment variables win over the file,
    # so only set what we deliberately want to override here.

    if ($Trace) {
        $env:OTEL_EXPORTER_OTLP_TRACES_ENDPOINT = 'http://localhost:4318/v1/traces'
        $env:OTEL_SERVICE_NAME = 'elysia-app'
        Write-Ok "Tracing enabled -> $($env:OTEL_EXPORTER_OTLP_TRACES_ENDPOINT)"
    } else {
        # Make sure a stale value from the parent shell does not leak in.
        Remove-Item Env:OTEL_EXPORTER_OTLP_TRACES_ENDPOINT -ErrorAction SilentlyContinue
    }

    # --- Prisma ------------------------------------------------------------

    # bunx, not `bun run prisma` - there is no "prisma" script in package.json,
    # so `bun run` would only work via its node_modules/.bin fallback.
    Write-Step "Generating Prisma client"
    bunx prisma generate
    if ($LASTEXITCODE -ne 0) { throw "prisma generate failed." }

    if (-not $SkipMigrate) {
        Write-Step "Applying migrations"
        bunx prisma migrate deploy
        if ($LASTEXITCODE -ne 0) {
            Write-Err2 "prisma migrate deploy failed."
            Write-Warn2 "If this is a fresh cluster, check that .\scripts\pg-local.ps1 init completed."
            throw "Migration failed."
        }
    } else {
        Write-Warn2 "Skipping migrations (-SkipMigrate)"
    }

    # --- Run ---------------------------------------------------------------

    Write-Step "Starting backend on https://pipesmith.localhost:3000"
    Write-Warn2 "Frontend: cd app\packages\admin-fe; npm run start  (http://localhost:7331)"
    Write-Host ""
    bun run dev
} finally {
    Pop-Location
}
