param(
    [switch]$Postgres,
    [ValidateSet('all', 'hooks', 'backend', 'frontend')]
    [string]$Suite = 'all'
)

$CurrentStage = 1

$ErrorActionPreference = 'Continue'
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$tempDir = Join-Path ([System.IO.Path]::GetTempPath()) ('workday-evals-' + [guid]::NewGuid().ToString('N'))
$results = New-Object System.Collections.Generic.List[object]

function Add-SuiteResult {
    param([string]$Name, [int]$Passed, [int]$Failed, [int]$Pending, [bool]$Ok, [string]$Note)
    $status = 'FAIL'
    if ($Ok) { $status = 'PASS' }
    $results.Add([pscustomobject]@{
        Suite = $Name; Passed = $Passed; Failed = $Failed; Pending = $Pending; Status = $status; Note = $Note
    })
}

function Read-JUnitCounts {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    [xml]$xml = Get-Content -LiteralPath $Path -Raw -Encoding UTF8
    $total = 0; $failed = 0; $skipped = 0
    foreach ($node in $xml.SelectNodes('//testsuite')) {
        $total += [int]$node.GetAttribute('tests')
        $failed += [int]('0' + $node.GetAttribute('failures')) + [int]('0' + $node.GetAttribute('errors'))
        $skipped += [int]('0' + $node.GetAttribute('skipped'))
    }
    [pscustomobject]@{ Passed = $total - $failed - $skipped; Failed = $failed; Pending = $skipped }
}

function Add-JUnitResult {
    param([string]$Name, [string]$XmlPath, [int]$ExitCode)
    $counts = Read-JUnitCounts $XmlPath
    if ($null -eq $counts) {
        Add-SuiteResult $Name 0 0 0 $false "no se genero el reporte JUnit (codigo de salida $ExitCode)"
        return
    }
    $ok = ($ExitCode -eq 0) -and ($counts.Failed -eq 0)
    $note = ''
    if (-not $ok -and $counts.Failed -eq 0) { $note = "codigo de salida $ExitCode" }
    Add-SuiteResult $Name $counts.Passed $counts.Failed $counts.Pending $ok $note
}

function Invoke-HooksSuite {
    Write-Host '== Suite: hooks =='
    $lines = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root '.claude\hooks\tests\Test-Hooks.ps1') |
        ForEach-Object { Write-Host $_; $_ }
    $code = $LASTEXITCODE
    $match = $lines | Select-String -Pattern '^Total: (\d+)/(\d+) PASS' | Select-Object -Last 1
    if ($null -eq $match) {
        Add-SuiteResult 'hooks' 0 0 0 $false "no se encontro la linea 'Total' (codigo de salida $code)"
        return
    }
    $passed = [int]$match.Matches[0].Groups[1].Value
    $total = [int]$match.Matches[0].Groups[2].Value
    Add-SuiteResult 'hooks' $passed ($total - $passed) 0 (($code -eq 0) -and ($passed -eq $total)) ''
}

function Invoke-BackendSuite {
    Write-Host '== Suite: backend =='
    $backend = Join-Path $root 'backend'
    $python = Join-Path $backend '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python)) {
        Write-Host 'Falta backend\.venv. Crealo con Python 3.11 e instala requirements-dev.txt.'
        Add-SuiteResult 'backend' 0 0 0 $false 'falta backend\.venv'
        return
    }
    $xmlPath = Join-Path $tempDir 'backend.xml'
    Push-Location $backend
    try {
        & $python -m pytest -p no:cacheprovider -rs "--junitxml=$xmlPath"
        $code = $LASTEXITCODE
    }
    finally { Pop-Location }
    Add-JUnitResult 'backend' $xmlPath $code
}

function Invoke-FrontendSuite {
    Write-Host '== Suite: frontend =='
    $frontend = Join-Path $root 'frontend'
    if (-not (Test-Path -LiteralPath (Join-Path $frontend 'node_modules\.bin\vitest.cmd'))) {
        Write-Host 'Falta frontend\node_modules. Ejecuta npm install en frontend.'
        Add-SuiteResult 'frontend' 0 0 0 $false 'falta frontend\node_modules'
        return
    }
    if ($null -eq (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
        Write-Host 'No se encontro npm en el PATH.'
        Add-SuiteResult 'frontend' 0 0 0 $false 'falta npm'
        return
    }
    $xmlPath = Join-Path $tempDir 'frontend.xml'
    Push-Location $frontend
    try {
        & npm.cmd test -- --reporter=default --reporter=junit "--outputFile.junit=$xmlPath"
        $code = $LASTEXITCODE
    }
    finally { Pop-Location }
    Add-JUnitResult 'frontend' $xmlPath $code
}

$previousStage = $env:HARNESS_STAGE
$env:HARNESS_STAGE = [string]$CurrentStage
New-Item -ItemType Directory -Path $tempDir | Out-Null
try {
    Write-Host "Etapa actual: $CurrentStage"
    Write-Host ''
    if ($Suite -in @('all', 'hooks')) { Invoke-HooksSuite; Write-Host '' }
    if ($Suite -in @('all', 'backend')) { Invoke-BackendSuite; Write-Host '' }
    if ($Suite -in @('all', 'frontend')) { Invoke-FrontendSuite; Write-Host '' }
    if ($Postgres) {
        Write-Host 'Todavia no hay pruebas sobre Postgres en esta etapa.'
        Write-Host ''
    }
}
finally {
    $env:HARNESS_STAGE = $previousStage
    Remove-Item -LiteralPath $tempDir -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "== Resumen (etapa actual: $CurrentStage) =="
Write-Host ('{0,-10} {1,10} {2,9} {3,11}  {4}' -f 'Suite', 'Aprobadas', 'Fallidas', 'Pendientes', 'Estado')
foreach ($r in $results) {
    $line = '{0,-10} {1,10} {2,9} {3,11}  {4}' -f $r.Suite, $r.Passed, $r.Failed, $r.Pending, $r.Status
    if ($r.Note) { $line += "  ($($r.Note))" }
    Write-Host $line
}
if (@($results | Where-Object { $_.Status -eq 'FAIL' }).Count -gt 0) {
    Write-Host 'Resultado: FAIL'
    exit 1
}
Write-Host 'Resultado: PASS'
exit 0
