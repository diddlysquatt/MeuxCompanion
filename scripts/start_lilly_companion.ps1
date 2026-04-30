$ErrorActionPreference = "Stop"

$root = "C:\Users\timse\Desktop\LillyCompanion"
$baseUrl = "http://127.0.0.1:8012"
$healthUrl = "$baseUrl/api/health"
$logDir = Join-Path $root "runtime-logs"
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

function Test-LillyHealth {
    param(
        [int]$TimeoutSeconds = 3
    )

    try {
        $response = Invoke-RestMethod -Uri $healthUrl -TimeoutSec $TimeoutSeconds
        return $response.status -eq "ok"
    } catch {
        return $false
    }
}

function Get-LillyListener {
    return Get-NetTCPConnection -LocalPort 8012 -State Listen -ErrorAction SilentlyContinue |
        Select-Object -First 1
}

function Get-LillyProcessStartTimeUtc {
    $listener = Get-LillyListener
    if (-not $listener) {
        return $null
    }
    try {
        return (Get-Process -Id $listener.OwningProcess -ErrorAction Stop).StartTime.ToUniversalTime()
    } catch {
        return $null
    }
}

function Get-LillyBackendCodeStampUtc {
    $paths = @(
        (Join-Path $root "main_app.py"),
        (Join-Path $root "backend")
    )
    $items = foreach ($path in $paths) {
        if (Test-Path $path) {
            if ((Get-Item $path).PSIsContainer) {
                Get-ChildItem -Path $path -Recurse -File -Include *.py -ErrorAction SilentlyContinue
            } else {
                Get-Item $path -ErrorAction SilentlyContinue
            }
        }
    }
    if (-not $items) {
        return $null
    }
    return (($items | Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1).LastWriteTimeUtc)
}

function Test-LillyBackendStale {
    $processStart = Get-LillyProcessStartTimeUtc
    $codeStamp = Get-LillyBackendCodeStampUtc
    if (-not $processStart -or -not $codeStamp) {
        return $false
    }
    return $codeStamp -gt $processStart
}

function Stop-LillyProcess {
    $listener = Get-LillyListener
    if (-not $listener) {
        return
    }
    try {
        Stop-Process -Id $listener.OwningProcess -Force -ErrorAction Stop
        Start-Sleep -Seconds 2
    } catch {
        Write-Warning "Failed to stop existing Lilly backend process $($listener.OwningProcess): $($_.Exception.Message)"
    }
}

if ((Test-LillyHealth) -and (Test-LillyBackendStale)) {
    Stop-LillyProcess
}

if (-not (Test-LillyHealth)) {
    Stop-LillyProcess

    $timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $stdoutLog = Join-Path $logDir "uvicorn-8012-$timestamp.out.log"
    $stderrLog = Join-Path $logDir "uvicorn-8012-$timestamp.err.log"

    Start-Process `
        -FilePath "python" `
        -ArgumentList "-m", "uvicorn", "main_app:app", "--host", "127.0.0.1", "--port", "8012" `
        -WorkingDirectory $root `
        -RedirectStandardOutput $stdoutLog `
        -RedirectStandardError $stderrLog `
        -WindowStyle Hidden | Out-Null

    $deadline = (Get-Date).AddSeconds(30)
    do {
        Start-Sleep -Milliseconds 750
        $healthy = Test-LillyHealth
    } until ($healthy -or (Get-Date) -ge $deadline)

    if (-not $healthy) {
        throw "Lilly Companion failed to become healthy on port 8012. Check logs: $stdoutLog / $stderrLog"
    }
}

Start-Process $baseUrl | Out-Null
