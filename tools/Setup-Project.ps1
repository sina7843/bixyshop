[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
foreach ($program in @('node','git','claude')) {
  if (-not (Get-Command $program -ErrorAction SilentlyContinue)) { throw "$program missing. Run 01-INSTALL-TOOLS.cmd." }
}
& node 'tools\validate-package.mjs'
if ($LASTEXITCODE -ne 0) { throw 'BixyShop package validation failed.' }
& node --test '.claude\tests\guardrails.test.mjs'
if ($LASTEXITCODE -ne 0) { throw 'BixyShop guardrail tests failed.' }
if (-not (Test-Path '.git')) {
  & git init -b main
  if ($LASTEXITCODE -ne 0) { throw 'git init failed.' }
}
$commitCount = [string](& git rev-list --all --count 2>$null)
if ([string]::IsNullOrWhiteSpace($commitCount) -or [int]$commitCount.Trim() -eq 0) {
  $user = [string](& git config --local user.name)
  if ([string]::IsNullOrWhiteSpace($user)) { & git config --local user.name 'BixyShop Developer' }
  $email = [string](& git config --local user.email)
  if ([string]::IsNullOrWhiteSpace($email)) { & git config --local user.email 'developer@local.invalid' }
  & git add -A
  if ($LASTEXITCODE -ne 0) { throw 'Could not stage BixyShop starter.' }
  & git commit -m 'chore: baseline BixyShop starter'
  if ($LASTEXITCODE -ne 0) { throw 'Could not create Git baseline. Do not start BIXY-01.' }
  $backupDir = Join-Path $Root '.bixy-backups'
  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
  & git bundle create (Join-Path $backupDir 'baseline.bundle') --all
  if ($LASTEXITCODE -ne 0) { throw 'Could not create baseline bundle.' }
  $sha = (Get-FileHash (Join-Path $backupDir 'baseline.bundle') -Algorithm SHA256).Hash.ToLowerInvariant()
  [System.IO.File]::WriteAllText((Join-Path $backupDir 'baseline.bundle.sha256'), "$sha  baseline.bundle`r`n", [System.Text.UTF8Encoding]::new($false))
}
$after = [string](& git rev-list --all --count)
if ([string]::IsNullOrWhiteSpace($after) -or [int]$after.Trim() -lt 1) { throw 'Baseline commit missing.' }
if (-not (Test-Path '.bixy-backups\baseline.bundle')) { Write-Warning 'No local recovery bundle; add a private Git remote.' }
Write-Host "BixyShop ready; Git commits: $after. Next 03-CHECK-PACKAGE.cmd" -ForegroundColor Green
