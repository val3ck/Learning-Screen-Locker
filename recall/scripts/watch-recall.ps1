param(
    [Parameter(Mandatory=$true)][int]$WatchPid,
    [Parameter(Mandatory=$true)][long]$StartUtcTicks
)
$ErrorActionPreference = 'Stop'
$recallRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$launcher = Join-Path $PSScriptRoot 'launch-recall.ps1'
$local = Join-Path $env:LOCALAPPDATA 'SQL Recall'
$log = Join-Path $local 'launcher.log'
$settings = Join-Path $local 'statistics/settings.json'

function Write-MonitorLog([string]$message) {
    try {
        New-Item -ItemType Directory -Path $local -Force | Out-Null
        Add-Content -LiteralPath $log -Value ((Get-Date -Format o) + ' monitor ' + $message)
    } catch { }
}

function Get-WatchedRecall {
    $target = Get-Process -Id $WatchPid -ErrorAction Stop
    $targetPath = $target.Path
    if (!$targetPath -or [IO.Path]::GetFileName($targetPath) -ne 'SQL Recall.exe' -or
        !$targetPath.StartsWith($recallRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or
        $target.StartTime.ToUniversalTime().Ticks -ne $StartUtcTicks) {
        throw 'The requested process is not this Recall instance.'
    }
    $null = $target.Handle
    $target
}

function Test-AutostartEnabled {
    try {
        $config = Get-Content -LiteralPath $settings -Raw | ConvertFrom-Json
        return ($config.autoStart -is [bool] -and $config.autoStart)
    } catch {
        return $false
    }
}

$sha = [Security.Cryptography.SHA256]::Create()
try {
    $rootKey = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($recallRoot.ToUpperInvariant()))).Replace('-', '')
} finally {
    $sha.Dispose()
}
$mutex = [Threading.Mutex]::new($false, "Local\SQLRecallMonitor-$rootKey")
$held = $false
try {
    try { $held = $mutex.WaitOne(0) }
    catch [Threading.AbandonedMutexException] { $held = $true }
    if (!$held) { return }
    $target = Get-WatchedRecall
    Write-MonitorLog ("watching process " + $target.Id)
    $restarts = 0
    while ($target) {
        $started = $target.StartTime
        $watchedId = $target.Id
        $target.WaitForExit()
        $exitCode = $target.ExitCode
        $target.Dispose()
        Write-MonitorLog ("process $watchedId exited with code $exitCode")
        if ($exitCode -eq 0 -or !(Test-AutostartEnabled)) { break }
        if (((Get-Date) - $started).TotalMinutes -ge 5) { $restarts = 0 }
        if ($restarts -ge 2) {
            Write-MonitorLog 'automatic restart limit reached'
            break
        }
        $restarts++
        Start-Sleep -Seconds (5 * $restarts)
        if (!(Test-AutostartEnabled)) { break }
        Write-MonitorLog "restarting Recall after code $exitCode"
        $target = & $launcher -Background -ReturnProcess
    }
} catch {
    Write-MonitorLog ('error: ' + $_.Exception.Message)
    throw
} finally {
    if ($held) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
