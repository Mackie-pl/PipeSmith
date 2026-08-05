<#
.SYNOPSIS
    Portable PostgreSQL for PipeSmith - no Docker, no WSL, no Windows service.

.DESCRIPTION
    Downloads the official EDB PostgreSQL binary archive (the same binaries the
    installer ships, just without the installer), unpacks it under .local\pgsql,
    and runs a cluster out of .local\pgdata on demand.

    Nothing is installed system-wide, nothing autostarts, and nothing runs when
    you are not working. Delete the .local folder to undo everything.

    PipeSmith does NOT need the pgvector extension: the datasource `extensions`
    line in schema.prisma is commented out, the `Vector` model stores embeddings
    as Bytes (BYTEA), and no migration issues CREATE EXTENSION. Stock PostgreSQL
    is sufficient.

.PARAMETER Command
    init    - download binaries (if needed), create the cluster, create the DB
    start   - start the server
    stop    - stop the server
    restart - stop then start
    status  - report whether the server is running
    psql    - open an interactive psql session against the app database
    logs    - tail the server log
    reset   - DESTROY the cluster and recreate it empty (asks first)

.EXAMPLE
    .\scripts\pg-local.ps1 init
    .\scripts\pg-local.ps1 start
    .\scripts\pg-local.ps1 stop
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)]
    [ValidateSet('init', 'start', 'stop', 'restart', 'status', 'psql', 'logs', 'reset')]
    [string]$Command = 'status',

    # PostgreSQL 17.10 Windows x64 binaries from the EDB download page.
    # If this link ever rotates, grab the current one from
    # https://www.enterprisedb.com/download-postgresql-binaries and pass -ZipUrl,
    # or download it yourself and pass -ZipPath.
    [string]$ZipUrl = 'https://sbp.enterprisedb.com/getfile.jsp?fileid=1260307',

    # Use an already-downloaded zip instead of fetching one.
    [string]$ZipPath,

    [int]$Port = 5432,
    [string]$DbUser = 'user',
    [string]$DbPassword = 'password',
    [string]$DbName = 'db'
)

$ErrorActionPreference = 'Stop'

$RepoRoot = Split-Path -Parent $PSScriptRoot
$LocalDir = Join-Path $RepoRoot '.local'
$PgRoot   = Join-Path $LocalDir 'pgsql'
$PgBin    = Join-Path $PgRoot 'bin'
$PgData   = Join-Path $LocalDir 'pgdata'
$LogFile  = Join-Path $LocalDir 'postgres.log'

$PgCtl    = Join-Path $PgBin 'pg_ctl.exe'
$InitDb   = Join-Path $PgBin 'initdb.exe'
$Psql     = Join-Path $PgBin 'psql.exe'
$CreateDb = Join-Path $PgBin 'createdb.exe'

function Write-Step($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Write-Warn2($msg){ Write-Host "    $msg" -ForegroundColor Yellow }

<#
    Validate a PostgreSQL tree properly.

    Checking only for bin\pg_ctl.exe is not enough: a partially completed copy
    can leave the executables in place while share\ is still missing, and initdb
    then fails with "postgres.bki does not exist". Check one representative file
    from each directory that must be present.
#>
function Test-PgTree {
    param([string]$Root)
    if (-not $Root -or -not (Test-Path $Root)) { return $false }
    $required = @(
        'bin\pg_ctl.exe',
        'bin\initdb.exe',
        'bin\psql.exe',
        'bin\createdb.exe',
        'bin\postgres.exe',
        'share\postgres.bki'   # initdb reads this; absent in a truncated copy
    )
    foreach ($rel in $required) {
        if (-not (Test-Path (Join-Path $Root $rel))) { return $false }
    }
    return $true
}

function Test-BinariesPresent {
    return (Test-PgTree $PgRoot)
}

<#
    Windows file operations on freshly extracted binaries routinely fail with
    "used by another process" because Defender (or Search indexing) has the file
    open for scanning. Those locks are transient, so retry with a short backoff
    instead of giving up.
#>
function Invoke-WithRetry {
    param(
        [scriptblock]$Action,
        [int]$Attempts = 6,
        [int]$DelayMs = 750,
        [string]$What = 'file operation'
    )
    for ($i = 1; $i -le $Attempts; $i++) {
        try {
            & $Action
            return
        } catch {
            if ($i -eq $Attempts) {
                throw "$What failed after $Attempts attempts: $($_.Exception.Message)"
            }
            Write-Warn2 "$What locked (attempt $i/$Attempts) - retrying in $([math]::Round($DelayMs/1000,1))s..."
            Start-Sleep -Milliseconds $DelayMs
            $DelayMs = [int]($DelayMs * 1.5)
        }
    }
}

function Remove-Path-Hard {
    param([string]$Path)
    if (-not (Test-Path $Path)) { return }
    Invoke-WithRetry -What "Removing $Path" -Action {
        Remove-Item -Recurse -Force $Path -ErrorAction Stop
    }
}

function Remove-Path-BestEffort {
    param([string]$Path)
    if (-not (Test-Path $Path)) { return }
    try {
        Remove-Item -Recurse -Force $Path -ErrorAction Stop
        Write-Ok "Removed $Path"
    } catch {
        Write-Warn2 "Could not fully remove $Path - a file in it is locked."
        Write-Warn2 "Harmless: it only wastes disk. Delete it manually after a reboot."
    }
}

<#
    Extract ONLY the parts of the EDB archive we actually need.

    The archive also ships pgAdmin 4 (a ~300 MB Electron app), StackBuilder,
    documentation and debug symbols. PipeSmith uses none of it, it is the bulk
    of the download, and its files - pgAdmin's default_app.asar in particular -
    are the ones that end up locked by other processes and break extraction.

    Expand-Archive cannot filter, so drive System.IO.Compression directly.
#>
function Expand-PgArchive {
    param([string]$Zip, [string]$Destination)

    Add-Type -AssemblyName System.IO.Compression.FileSystem -ErrorAction SilentlyContinue

    $archive = [System.IO.Compression.ZipFile]::OpenRead($Zip)
    try {
        # Detect the archive's root folder rather than assuming it is "pgsql".
        $rootPrefix = $null
        foreach ($e in $archive.Entries) {
            if ($e.FullName -match '^([^/]+)/bin/pg_ctl\.exe$') {
                $rootPrefix = $Matches[1] + '/'
                break
            }
        }
        if (-not $rootPrefix) {
            throw "Could not locate */bin/pg_ctl.exe inside $Zip - archive is corrupt or not the PostgreSQL binaries package."
        }

        $wanted = @("${rootPrefix}bin/", "${rootPrefix}lib/", "${rootPrefix}share/")

        $entries = @($archive.Entries | Where-Object {
            $name = $_.FullName
            if ($name.EndsWith('/')) { return $false }
            foreach ($w in $wanted) {
                if ($name.StartsWith($w, [StringComparison]::OrdinalIgnoreCase)) { return $true }
            }
            return $false
        })

        $total = $entries.Count
        if ($total -eq 0) { throw "Archive contains no bin/, lib/ or share/ entries under $rootPrefix" }

        Write-Ok "Extracting $total files (skipping pgAdmin, StackBuilder, docs, symbols)"

        $i = 0
        $bytes = 0L
        foreach ($entry in $entries) {
            $i++
            $rel = $entry.FullName.Substring($rootPrefix.Length).Replace('/', '\')
            $target = Join-Path $Destination $rel
            $dir = Split-Path -Parent $target
            if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
            [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true)
            $bytes += $entry.Length
            if ($i % 500 -eq 0) {
                Write-Host "        $i/$total files..." -ForegroundColor DarkGray
            }
        }
        Write-Ok ("Extracted {0} files, {1:N0} MB" -f $total, ($bytes / 1MB))
    } finally {
        $archive.Dispose()
    }
}

function Install-Binaries {
    if (Test-BinariesPresent) {
        Write-Ok "PostgreSQL binaries already present at $PgRoot"
        return
    }

    if (Test-Path $PgRoot) {
        # Best-effort: a partial tree from an older run may contain a locked
        # pgAdmin file. Extraction overwrites bin/lib/share regardless, so any
        # leftovers are harmless clutter rather than a reason to fail.
        Write-Warn2 "Existing $PgRoot is incomplete - reinstalling over it."
        Remove-Path-BestEffort $PgRoot
    }

    New-Item -ItemType Directory -Force -Path $LocalDir | Out-Null
    $zip = $ZipPath

    if (-not $zip) {
        $zip = Join-Path $LocalDir 'postgresql-binaries.zip'
        if (-not (Test-Path $zip)) {
            Write-Step "Downloading PostgreSQL binaries (~350 MB, one time)..."
            Write-Warn2 "Source: $ZipUrl"
            $oldProgress = $ProgressPreference
            # Invoke-WebRequest is dramatically slower with the progress bar on
            $ProgressPreference = 'SilentlyContinue'
            try {
                Invoke-WebRequest -Uri $ZipUrl -OutFile $zip -UseBasicParsing
            } finally {
                $ProgressPreference = $oldProgress
            }
        } else {
            Write-Ok "Reusing previously downloaded archive: $zip"
        }
    }

    if (-not (Test-Path $zip)) {
        throw "Archive not found: $zip"
    }

    # Sanity check: EDB occasionally serves an HTML error page with a .zip name.
    # Stream the first two bytes - do not slurp a 350 MB file into memory.
    $head = New-Object byte[] 2
    $fs = [System.IO.File]::OpenRead($zip)
    try { $null = $fs.Read($head, 0, 2) } finally { $fs.Dispose() }
    if ($head[0] -ne 0x50 -or $head[1] -ne 0x4B) {
        throw @"
The downloaded file is not a zip archive (it is probably an HTML error page).
The EDB file id in -ZipUrl has likely rotated.

Fix: open https://www.enterprisedb.com/download-postgresql-binaries
     download the 'Windows x86-64' archive for PostgreSQL 17 yourself, then run
     .\scripts\pg-local.ps1 init -ZipPath <path-to-zip>

Delete $zip before retrying.
"@
    }

    # Leftover temp dir from older versions of this script. It may contain a
    # locked pgAdmin file, so removal is best-effort - it is not needed either
    # way, since we now extract straight into $PgRoot.
    Remove-Path-BestEffort (Join-Path $LocalDir '_extract')

    Write-Step "Extracting binaries..."
    New-Item -ItemType Directory -Force -Path $PgRoot | Out-Null
    Expand-PgArchive -Zip $zip -Destination $PgRoot

    if (-not (Test-BinariesPresent)) {
        throw @"
Extraction completed but the tree at $PgRoot is incomplete.

Most likely the cached archive is truncated. Delete it and retry:

    Remove-Item '$zip'
    .\scripts\pg-local.ps1 init
"@
    }
    Write-Ok "Binaries installed at $PgRoot"
}

function Test-ServerRunning {
    if (-not (Test-Path $PgData)) { return $false }
    # pg_ctl wants the sub-command first; exit 0 = running, 3 = stopped.
    & $PgCtl status -D $PgData *> $null
    return ($LASTEXITCODE -eq 0)
}

function Initialize-Cluster {
    if (Test-Path (Join-Path $PgData 'PG_VERSION')) {
        Write-Ok "Cluster already initialised at $PgData"
        return
    }

    Write-Step "Initialising cluster at $PgData"
    New-Item -ItemType Directory -Force -Path $PgData | Out-Null

    $pwFile = Join-Path $LocalDir '.initpw'
    Set-Content -Path $pwFile -Value $DbPassword -NoNewline -Encoding ASCII
    try {
        # -A sets both host and local auth; --auth-local is meaningless on Windows.
        & $InitDb --pgdata=$PgData --username=$DbUser --pwfile=$pwFile `
                  -A scram-sha-256 --encoding=UTF8 --locale=C
        if ($LASTEXITCODE -ne 0) { throw "initdb failed with exit code $LASTEXITCODE" }
    } finally {
        Remove-Item $pwFile -Force -ErrorAction SilentlyContinue
    }

    # Keep the footprint small - this is a dev box, not a server. Defaults here
    # are already modest, but this makes it explicit and bounds the connections.
    $conf = Join-Path $PgData 'postgresql.conf'
    Add-Content -Path $conf -Value @"

# --- PipeSmith local dev tuning (appended by scripts/pg-local.ps1) ---
port = $Port
listen_addresses = 'localhost'
max_connections = 50
shared_buffers = 128MB
work_mem = 4MB
maintenance_work_mem = 64MB
effective_cache_size = 512MB
max_worker_processes = 4
max_parallel_workers = 2
max_parallel_workers_per_gather = 1
logging_collector = off
"@
    Write-Ok "Cluster initialised (superuser '$DbUser', port $Port)"
}

function Start-Server {
    if (-not (Test-BinariesPresent)) { throw "Binaries missing. Run: .\scripts\pg-local.ps1 init" }
    if (-not (Test-Path (Join-Path $PgData 'PG_VERSION'))) { throw "No cluster. Run: .\scripts\pg-local.ps1 init" }

    if (Test-ServerRunning) {
        Write-Ok "PostgreSQL is already running on port $Port"
        return
    }

    Write-Step "Starting PostgreSQL on port $Port"
    & $PgCtl start -D $PgData -l $LogFile -o "-p $Port" -w
    if ($LASTEXITCODE -ne 0) {
        Write-Warn2 "Start failed. Last lines of $LogFile :"
        if (Test-Path $LogFile) { Get-Content $LogFile -Tail 20 }
        throw "pg_ctl start failed with exit code $LASTEXITCODE"
    }
    Write-Ok "Running. Log: $LogFile"
}

function Stop-Server {
    if (-not (Test-BinariesPresent)) { Write-Warn2 "Binaries missing - nothing to stop."; return }
    if (-not (Test-ServerRunning)) { Write-Ok "PostgreSQL is not running."; return }

    Write-Step "Stopping PostgreSQL"
    & $PgCtl stop -D $PgData -m fast -w
    Write-Ok "Stopped."
}

function New-AppDatabase {
    $env:PGPASSWORD = $DbPassword
    try {
        $exists = & $Psql -h localhost -p $Port -U $DbUser -d postgres -tAc `
            "SELECT 1 FROM pg_database WHERE datname='$DbName'"
        if ($exists -match '1') {
            Write-Ok "Database '$DbName' already exists"
        } else {
            Write-Step "Creating database '$DbName'"
            & $CreateDb -h localhost -p $Port -U $DbUser $DbName
            if ($LASTEXITCODE -ne 0) { throw "createdb failed with exit code $LASTEXITCODE" }
            Write-Ok "Database '$DbName' created"
        }
    } finally {
        Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    }
}

switch ($Command) {
    'init' {
        Install-Binaries
        Initialize-Cluster
        Start-Server
        New-AppDatabase
        Write-Host ""
        Write-Ok "Ready. DATABASE_URL=postgresql://${DbUser}:${DbPassword}@localhost:${Port}/${DbName}"
        Write-Ok "Next: .\scripts\dev-local.ps1"
    }
    'start'   { Start-Server }
    'stop'    { Stop-Server }
    'restart' { Stop-Server; Start-Server }
    'status'  {
        if (-not (Test-BinariesPresent)) {
            Write-Warn2 "Binaries not installed. Run: .\scripts\pg-local.ps1 init"
        } elseif (Test-ServerRunning) {
            Write-Ok "PostgreSQL is RUNNING on port $Port"
        } else {
            Write-Warn2 "PostgreSQL is STOPPED"
        }
    }
    'psql' {
        $env:PGPASSWORD = $DbPassword
        try { & $Psql -h localhost -p $Port -U $DbUser -d $DbName }
        finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue }
    }
    'logs' {
        if (Test-Path $LogFile) { Get-Content $LogFile -Tail 50 -Wait }
        else { Write-Warn2 "No log file yet at $LogFile" }
    }
    'reset' {
        $answer = Read-Host "This DELETES all local database data in $PgData. Type 'yes' to continue"
        if ($answer -ne 'yes') { Write-Warn2 "Aborted."; break }
        Stop-Server
        Remove-Path-Hard $PgData
        Initialize-Cluster
        Start-Server
        New-AppDatabase
        Write-Ok "Cluster reset. Run .\scripts\dev-local.ps1 to re-apply migrations."
    }
}
