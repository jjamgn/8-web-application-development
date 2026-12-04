param(
    [Parameter(Mandatory = $true)][string]$WeedExe,
    [string]$DataDirectory = '',
    [int]$S3Port = 8333,
    [int]$MasterPort = 9333,
    [int]$VolumePort = 9340,
    [int]$FilerPort = 8888
)
$ErrorActionPreference = 'Stop'
$blockRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
if (-not $DataDirectory) { $DataDirectory = Join-Path $blockRoot '.runtime/seaweedfs' }
$WeedExe = (Resolve-Path -LiteralPath $WeedExe).Path
# Windows PowerShell 5 turns redirected native stderr into NativeCommandError.
# SeaweedFS writes version output to stderr; capture both streams directly.
$versionProcess = New-Object System.Diagnostics.Process
$versionProcess.StartInfo.FileName = $WeedExe
$versionProcess.StartInfo.Arguments = 'version'
$versionProcess.StartInfo.UseShellExecute = $false
$versionProcess.StartInfo.CreateNoWindow = $true
$versionProcess.StartInfo.RedirectStandardOutput = $true
$versionProcess.StartInfo.RedirectStandardError = $true
try {
    [void]$versionProcess.Start()
    $stdout = $versionProcess.StandardOutput.ReadToEndAsync()
    $stderr = $versionProcess.StandardError.ReadToEndAsync()
    $versionProcess.WaitForExit()
    $version = $stdout.Result + $stderr.Result
    if ($versionProcess.ExitCode -ne 0 -or $version -notmatch '\b4\.55\b') { throw 'Use the pinned SeaweedFS 4.55 binary.' }
} finally { $versionProcess.Dispose() }
$envFile = Join-Path $PSScriptRoot '.env'
if (-not (Test-Path -LiteralPath $envFile)) { throw 'Copy .env.example to .env and configure separate Block 12 credentials.' }
$settings = @{}
foreach ($line in Get-Content -LiteralPath $envFile) {
    if ($line -match '^([A-Z_][A-Z0-9_]*)=(.*)$') { $settings[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'") }
}
foreach ($key in @('S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY')) {
    if (-not $settings[$key] -or $settings[$key] -eq 'CHANGE_ME') { throw "Configure $key in the private .env file." }
}
if ($settings['S3_BUCKET'] -notmatch '^block12[-a-z0-9]*$') { throw 'Use a separate block12-* bucket; do not reuse an older block bucket.' }
New-Item -ItemType Directory -Path $DataDirectory -Force | Out-Null
$DataDirectory = (Resolve-Path -LiteralPath $DataDirectory).Path
$previousAccess = $env:AWS_ACCESS_KEY_ID; $previousSecret = $env:AWS_SECRET_ACCESS_KEY; $previousBucket = $env:S3_BUCKET
try {
    $env:AWS_ACCESS_KEY_ID = $settings['S3_ACCESS_KEY_ID']; $env:AWS_SECRET_ACCESS_KEY = $settings['S3_SECRET_ACCESS_KEY']; $env:S3_BUCKET = $settings['S3_BUCKET']
    Write-Output "SeaweedFS 4.55; S3 loopback port $S3Port. Keep data directory: $DataDirectory"
    & $WeedExe @('mini', "-dir=$DataDirectory", '-ip=127.0.0.1', '-ip.bind=127.0.0.1', "-s3.port=$S3Port", "-master.port=$MasterPort", "-volume.port=$VolumePort", "-filer.port=$FilerPort", '-admin.ui=false', '-webdav=false', '-s3.port.iceberg=0', '-s3.port.lance=0')
    if ($LASTEXITCODE -ne 0) { throw 'SeaweedFS exited with an error. Check local port availability.' }
} finally {
    $env:AWS_ACCESS_KEY_ID = $previousAccess; $env:AWS_SECRET_ACCESS_KEY = $previousSecret; $env:S3_BUCKET = $previousBucket
}
