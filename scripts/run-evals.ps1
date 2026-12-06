param(
    [switch]$Postgres
)

$ErrorActionPreference = 'Continue'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$results = @()

Write-Host '== Suite: hooks =='
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root '.claude\hooks\tests\Test-Hooks.ps1')
$results += [pscustomobject]@{ Suite = 'hooks'; Status = $(if ($LASTEXITCODE -eq 0) { 'PASS' } else { 'FAIL' }) }

if ($Postgres) {
    Write-Host ''
    Write-Host 'Todavia no hay pruebas sobre Postgres en esta etapa.'
}

Write-Host ''
Write-Host '== Resumen =='
foreach ($r in $results) { Write-Host ('{0,-10} {1}' -f $r.Suite, $r.Status) }
if (@($results | Where-Object { $_.Status -eq 'FAIL' }).Count -gt 0) { exit 1 }
exit 0
