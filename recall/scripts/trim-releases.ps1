# Run directly for a preview. Only the release publisher passes -Apply automatically.
[CmdletBinding()]
param(
    [switch] $Apply,
    [ValidateRange(1, 9223372036854775807)] [long] $MaxBytes = 8GB,
    [ValidatePattern('^release-local-[A-Za-z0-9]{6}$')] [string] $Keep
)
$ErrorActionPreference = 'Stop'
$root = Get-Item -LiteralPath (Split-Path -Parent $PSScriptRoot) -Force
$link = [IO.FileAttributes]::ReparsePoint
if ($root.Attributes -band $link) { throw 'A linked release root cannot be cleaned.' }

function Read-Release([IO.DirectoryInfo] $Folder) {
    if ($Folder.Parent.FullName -ne $root.FullName -or $Folder.Name -cnotmatch '^release-local-[A-Za-z0-9]{6}$' -or
        ($Folder.Attributes -band $link)) { return }

    $marker = $package = $null
    [long] $bytes = 0
    foreach ($entry in $Folder.EnumerateFileSystemInfos()) {
        if ($entry.Name -eq 'win-unpacked' -and $entry -is [IO.DirectoryInfo]) {
            $package = $entry
        } elseif ($entry.Name -in 'release-ready.json','builder-debug.yml' -and $entry -is [IO.FileInfo] -and
                  -not ($entry.Attributes -band $link)) {
            if ($entry.Name -eq 'release-ready.json') { $marker = $entry }
            $bytes += $entry.Length
        } else { return }
    }
    if (!$package -or !$marker -or $marker.Length -gt 4096) { return }
    $manifest = [IO.File]::ReadAllText($marker.FullName) | ConvertFrom-Json
    if ($manifest.schema -ne 1 -or $manifest.product -cne 'sql-recall' -or
        $manifest.exeSha256 -notmatch '^[0-9a-f]{64}$' -or $manifest.archiveSha256 -notmatch '^[0-9a-f]{64}$') { return }

    # A relocated package counts towards the budget but can never be removed here.
    $relocated = [bool]($package.Attributes -band $link)
    if ($relocated) {
        $junction = Get-Item -LiteralPath $package.FullName -Force
        $expected = Join-Path $env:LOCALAPPDATA "Recall\releases\$($Folder.Name)\win-unpacked"
        if ($junction.LinkType -ne 'Junction' -or @($junction.Target)[0] -ne $expected) { return }
        $package = Get-Item -LiteralPath $expected -Force
        if ($package.Attributes -band $link) { return }
    }

    # Walk explicitly. Recursing with Windows PowerShell can follow nested junctions.
    $pending = [Collections.Generic.Stack[IO.DirectoryInfo]]::new()
    $pending.Push($package)
    while ($pending.Count) {
        foreach ($entry in $pending.Pop().EnumerateFileSystemInfos()) {
            if ($entry.Attributes -band $link) { return }
            if ($entry -is [IO.DirectoryInfo]) { $pending.Push($entry); continue }
            if ($entry.Name -match '^(\.env($|\.)|progress\.json$)|\.(sqlite3?|db)$') { return }
            $bytes += $entry.Length
        }
    }
    $exe = [IO.FileInfo]::new((Join-Path $package.FullName 'SQL Recall.exe'))
    $archive = [IO.FileInfo]::new((Join-Path $package.FullName 'resources\app.asar'))
    if (!$exe.Exists -or !$archive.Exists -or !$exe.Length -or !$archive.Length -or
        $exe.Length -ne $manifest.exeBytes -or $archive.Length -ne $manifest.archiveBytes) { return }
    [pscustomobject]@{
        Name = $Folder.Name; Path = $Folder.FullName; Date = $marker.LastWriteTimeUtc
        Bytes = $bytes; Relocated = $relocated; Exe = $exe.FullName; Archive = $archive.FullName; Manifest = $manifest
    }
}

function Get-RecallHash([string] $File) {
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = $null
    try {
        $stream = [IO.File]::OpenRead($File)
        [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '')
    } finally {
        if ($stream) { $stream.Dispose() }
        $sha.Dispose()
    }
}

function Test-Integrity($Release) {
    (Get-RecallHash $Release.Exe) -eq $Release.Manifest.exeSha256 -and
    (Get-RecallHash $Release.Archive) -eq $Release.Manifest.archiveSha256
}

function Protect-Reference([string] $Text) {
    foreach ($match in [regex]::Matches($Text, '(?i)release-local-[a-z0-9]{6}(?![a-z0-9])')) {
        $protected[$match.Value] = $true
    }
}

function Find-References {
    $shell = New-Object -ComObject WScript.Shell
    $locations = 'DesktopDirectory','CommonDesktopDirectory','Programs','CommonPrograms' |
        ForEach-Object { [Environment]::GetFolderPath($_) }
    $locations += Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar'
    $locations += Join-Path $env:USERPROFILE 'Desktop'
    foreach ($place in ($locations | Sort-Object -Unique)) {
        if (!$place -or !(Test-Path -LiteralPath $place -PathType Container)) { continue }
        $deep = $place -in [Environment]::GetFolderPath('Programs'),[Environment]::GetFolderPath('CommonPrograms')
        foreach ($file in Get-ChildItem -LiteralPath $place -Filter '*.lnk' -File -Recurse:$deep) {
            $shortcut = $shell.CreateShortcut($file.FullName)
            Protect-Reference "$($shortcut.TargetPath) $($shortcut.WorkingDirectory) $($shortcut.Arguments) $($shortcut.IconLocation)"
        }
    }
    foreach ($key in 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run','HKLM:\Software\Microsoft\Windows\CurrentVersion\Run') {
        if (Test-Path -LiteralPath $key) {
            foreach ($property in (Get-ItemProperty -LiteralPath $key).PSObject.Properties) { Protect-Reference $property.Value }
        }
    }
    foreach ($process in Get-Process -Name 'SQL Recall' -ErrorAction SilentlyContinue) {
        if (!$process.Path) { throw 'Cannot identify a running SQL Recall process. Skipping cleanup.' }
        Protect-Reference $process.Path
    }
}

$releases = @(foreach ($folder in $root.EnumerateDirectories('release-local-*')) {
    try { Read-Release $folder }
    catch { Write-Warning "Ignoring $($folder.Name): $($_.Exception.Message)" }
})
[long] $total = ($releases | Measure-Object -Property Bytes -Sum).Sum
$mode = if ($Apply) { 'apply' } else { 'preview' }
Write-Host "Release cache ($mode): $($releases.Count) packages, $total bytes, limit $MaxBytes bytes."
if ($Keep -and $Keep -notin $releases.Name) { throw "Published release $Keep could not be verified." }
if ($total -le $MaxBytes) { return }

# Verify the same files as the launcher before trusting any release for eviction or fallback.
$verified = @(foreach ($release in ($releases | Sort-Object Date,Name)) {
    if (Test-Integrity $release) { $release }
    else {
        Write-Warning "Ignoring damaged package $($release.Name)."
        $total -= $release.Bytes
    }
})
if ($Keep -and $Keep -notin $verified.Name) { throw "Published release $Keep failed integrity checks." }
if ($total -le $MaxBytes -or !$verified.Count) { return }
$protected = @{}
$protected[$verified[-1].Name] = $true
if ($Keep) { $protected[$Keep] = $true }

# Serialize the process check and removal with launch-recall.ps1, not the expensive hashing.
$mutex = [Threading.Mutex]::new($false, 'Local\SQLRecallLaunch')
$held = $false
try {
    try { $held = $mutex.WaitOne(5000) }
    catch [Threading.AbandonedMutexException] { $held = $true }
    if (!$held) { throw 'The Recall launcher is busy. Skipping cleanup.' }
    Find-References
    [long] $removed = 0
    foreach ($release in $verified) {
        if ($total -le $MaxBytes) { break }
        if ($release.Relocated -or $protected[$release.Name]) {
            Write-Host "Protected $($release.Name)"
            continue
        }
        if ($Apply) {
            # Only act on the original direct child, after rechecking its entire tree.
            $target = Get-Item -LiteralPath $release.Path -Force
            $current = Read-Release $target
            if (!$current -or $current.Relocated -or $current.Path -ne $release.Path -or
                $current.Date -ne $release.Date -or $current.Bytes -ne $release.Bytes -or
                $current.Manifest.exeSha256 -ne $release.Manifest.exeSha256 -or
                $current.Manifest.archiveSha256 -ne $release.Manifest.archiveSha256) {
                throw "Release $($release.Name) changed during cleanup. Stopping."
            }
            Remove-Item -LiteralPath $current.Path -Recurse -Force -ErrorAction Stop
        }
        Write-Host "$mode - evict $($release.Name) ($($release.Bytes) bytes)"
        $removed += $release.Bytes
        $total -= $release.Bytes
    }
    Write-Host "Release cache ($mode): $removed bytes evicted, $total bytes remaining."
    if ($total -gt $MaxBytes) { Write-Warning 'Protected releases exceed the limit. Retrying at the next publication.' }
} finally {
    if ($held) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
