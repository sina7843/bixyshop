[CmdletBinding()]
param([ValidatePattern('^(?:0?[1-7])$')][string]$Id)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
if (-not $Id) {
  $status = Get-Content (Join-Path $Root 'PROJECT_STATUS.md') -Raw -Encoding UTF8
  $match = [regex]::Match($status, '(?m)^- \[ \] BIXY-(0[1-7])\s*$')
  if (-not $match.Success) { throw 'No unchecked BIXY stage in PROJECT_STATUS.md.' }
  $normalized = $match.Groups[1].Value
} else {
  $normalized = $Id.PadLeft(2, '0')
}
$files = @(Get-ChildItem -Path (Join-Path $Root ("prompts\$normalized-*.md")) -File)
if ($files.Count -ne 1) { throw "Expected one BIXY-$normalized file, found $($files.Count)." }
$content = Get-Content $files[0].FullName -Raw -Encoding UTF8
$match = [regex]::Match($content, '(?s)```text\s*\r?\n(.*?)\r?\n```')
if (-not $match.Success) { throw ('No copyable text block in '+$files[0].Name) }
$prompt = $match.Groups[1].Value.Trim()
Set-Clipboard -Value $prompt
[System.IO.File]::WriteAllText((Join-Path $Root '.bixy-current-prompt.txt'), $prompt + [Environment]::NewLine, [System.Text.UTF8Encoding]::new($false))
Write-Host "Copied BIXY-$normalized to clipboard: $($files[0].Name)" -ForegroundColor Green
Write-Host 'Paste it into Claude Code. Execute only one stage at a time.'
