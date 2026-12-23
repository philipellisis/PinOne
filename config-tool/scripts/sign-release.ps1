<#
.SYNOPSIS
  Downloads the Windows exe from the latest (or a given) PinOne release, signs it
  with the hardware code-signing token, and re-uploads it to the same release.

.DESCRIPTION
  Requires: GitHub CLI (gh, already logged in with write access to the repo),
  the Windows SDK (for signtool.exe), and the signing token plugged in.
  signtool / the token driver will prompt for the token password.

.EXAMPLE
  .\scripts\sign-release.ps1
  .\scripts\sign-release.ps1 -Tag v3.1.1
#>
[CmdletBinding()]
param(
  [string]$Tag,                                                    # blank = latest release
  [string]$Repo = 'philipellisis/PinOne',
  [string]$Asset = 'pinone-config-tool.exe',
  [string]$Thumbprint = '0ba894c2eab0f72d809462fedbeb7ee695b85df4',
  [string]$TimestampUrl = 'http://timestamp.digicert.com'
)

$ErrorActionPreference = 'Stop'

function Find-SignTool {
  # Windows SDK location/version changes with updates, so search for it.
  $roots = @(
    "${env:ProgramFiles(x86)}\Windows Kits\10\bin",
    "$env:ProgramFiles\Windows Kits\10\bin"
  ) | Where-Object { $_ -and (Test-Path $_) }

  $candidates = foreach ($root in $roots) {
    Get-ChildItem -Path $root -Filter signtool.exe -Recurse -ErrorAction SilentlyContinue
  }
  if (-not $candidates) {
    $onPath = Get-Command signtool.exe -ErrorAction SilentlyContinue
    if ($onPath) { return $onPath.Source }
    throw 'signtool.exe not found. Install the Windows SDK (Signing Tools for Desktop Apps).'
  }

  # Prefer x64, then newest SDK version.
  $best = $candidates | Sort-Object `
    @{ Expression = { $_.Directory.Name -eq 'x64' }; Descending = $true },
    @{ Expression = {
         $v = $_.FullName -replace '.*\\bin\\(\d+(\.\d+){3})\\.*', '$1'
         try { [version]$v } catch { [version]'0.0.0.0' }
       }; Descending = $true } |
    Select-Object -First 1
  return $best.FullName
}

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
  throw 'GitHub CLI (gh) not found. Install it and run "gh auth login".'
}

$signtool = Find-SignTool
Write-Host "Using signtool: $signtool"

if (-not $Tag) {
  $Tag = (gh release view --repo $Repo --json tagName --jq .tagName)
  if ($LASTEXITCODE -ne 0 -or -not $Tag) { throw "Could not determine latest release of $Repo" }
}
Write-Host "Release: $Repo $Tag"

$workDir = Join-Path ([System.IO.Path]::GetTempPath()) ("pinone-sign-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $workDir | Out-Null
try {
  Write-Host "Downloading $Asset ..."
  gh release download $Tag --repo $Repo --pattern $Asset --dir $workDir
  if ($LASTEXITCODE -ne 0) { throw "Download failed (does release $Tag have an asset named $Asset?)" }

  $exe = Join-Path $workDir $Asset
  if (-not (Test-Path $exe)) { throw "Downloaded file not found: $exe" }

  $existing = Get-AuthenticodeSignature $exe
  if ($existing.Status -eq 'Valid') {
    Write-Host "$Asset on $Tag is already signed ($($existing.SignerCertificate.Subject)). Nothing to do."
    return
  }

  Write-Host 'Signing - enter the token password when prompted ...'
  & $signtool sign /a /tr $TimestampUrl /td sha256 /fd sha256 /sha1 $Thumbprint /v $exe
  if ($LASTEXITCODE -ne 0) { throw "signtool failed with exit code $LASTEXITCODE" }

  & $signtool verify /pa $exe
  if ($LASTEXITCODE -ne 0) { throw 'Signature verification failed; not uploading.' }

  Write-Host 'Uploading signed file (replacing existing asset) ...'
  gh release upload $Tag $exe --repo $Repo --clobber
  if ($LASTEXITCODE -ne 0) { throw 'Upload failed' }

  Write-Host "Done: signed $Asset uploaded to $Repo $Tag"
}
finally {
  Remove-Item -Recurse -Force $workDir -ErrorAction SilentlyContinue
}
