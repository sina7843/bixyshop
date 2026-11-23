[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
& node --test '.claude\tests\guardrails.test.mjs'
if ($LASTEXITCODE -ne 0) { throw 'Guardrail tests failed.' }
& node 'tools\validate-package.mjs'
if ($LASTEXITCODE -ne 0) { throw 'Package validation failed.' }
if (-not (Test-Path '.git')) { throw 'Run 02-SETUP-PROJECT.cmd first; .git missing.' }
$count = [string](& git rev-list --all --count 2>$null)
if ([string]::IsNullOrWhiteSpace($count) -or [int]$count.Trim() -lt 1) { throw 'No Git baseline commit; run 02-SETUP-PROJECT.cmd first.' }
if (-not (Test-Path '.bixy-backups\baseline.bundle')) { Write-Warning 'Local bundle missing; use a private remote for recovery.' }
Write-Host 'BixyShop starter validated.' -ForegroundColor Green
