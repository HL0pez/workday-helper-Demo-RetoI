param(
    [ValidateSet('All', 'E', 'A')]
    [string]$Priority = 'All'
)

$ErrorActionPreference = 'Continue'
$OutputEncoding = New-Object System.Text.UTF8Encoding $false

$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..\..')).TrimEnd('\')
$hookScripts = @{
    pre  = Join-Path $root '.claude\hooks\pre-tool-guard.ps1'
    post = Join-Path $root '.claude\hooks\post-edit-check.ps1'
}
$casesFile = Join-Path $PSScriptRoot 'fixtures\cases.json'
$sandbox = Join-Path ([System.IO.Path]::GetTempPath()) ('hook sandbox ' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $sandbox | Out-Null
$fakeDbUrl = 'postgresql' + '://' + 'fake_user' + ':' + 'fake_pass_123' + '@' + 'localhost:5433/fake_db'
$previousProjectDir = $env:CLAUDE_PROJECT_DIR

function ConvertTo-JsonText {
    param([string]$Value)
    $quoted = $Value | ConvertTo-Json
    return $quoted.Substring(1, $quoted.Length - 2)
}

function Invoke-HookScript {
    param([string]$Script, [string]$InputText, [string]$ProjectDir)
    $env:CLAUDE_PROJECT_DIR = $ProjectDir
    $output = $InputText | & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Script 2>&1 | ForEach-Object { "$_" }
    return [pscustomobject]@{ Code = $LASTEXITCODE; Output = ($output -join ' ') }
}

$text = Get-Content -LiteralPath $casesFile -Raw -Encoding UTF8
$text = $text.Replace('{{ROOT}}', (ConvertTo-JsonText $root.Replace('\', '/')))
$text = $text.Replace('{{ROOT_BS}}', (ConvertTo-JsonText $root))
$text = $text.Replace('{{SANDBOX}}', (ConvertTo-JsonText $sandbox.TrimEnd('\').Replace('\', '/')))
$text = $text.Replace('{{FAKE_DB_URL}}', (ConvertTo-JsonText $fakeDbUrl))
$cases = $text | ConvertFrom-Json

Write-Host "Proyecto: $root"
Write-Host "Sandbox:  $sandbox"
Write-Host ''

$results = @()
try {
    foreach ($case in $cases) {
        if ($Priority -ne 'All' -and $case.priority -ne $Priority) { continue }
        if ($case.file) {
            $target = Join-Path $sandbox $case.file.path
            New-Item -ItemType Directory -Path (Split-Path $target -Parent) -Force | Out-Null
            [System.IO.File]::WriteAllText($target, [string]$case.file.content, (New-Object System.Text.UTF8Encoding $false))
        }
        if ($null -ne $case.rawInput) { $inputText = [string]$case.rawInput } else { $inputText = $case.payload | ConvertTo-Json -Depth 10 -Compress }
        if ($case.hook -eq 'post') { $projectDir = $sandbox } else { $projectDir = $root }
        $run = Invoke-HookScript -Script $hookScripts[$case.hook] -InputText $inputText -ProjectDir $projectDir
        $passed = ($run.Code -eq [int]$case.expect)
        if ($passed -and $run.Code -eq 2 -and $null -eq $case.rawInput -and $run.Output -match 'no es JSON valido|esta vacia') { $passed = $false }
        $reasonFailed = $false
        if ($passed -and $null -ne $case.expectReason) {
            $hookOutput = [string]$run.Output
            if ($hookOutput.IndexOf([string]$case.expectReason, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
                $passed = $false
                $reasonFailed = $true
            }
        }
        $status = if ($passed) { 'PASS' } else { 'FAIL' }
        $results += [pscustomobject]@{ Id = $case.id; Priority = $case.priority; Status = $status }
        Write-Host ('{0,-7} {1} {2}  esperado={3} obtenido={4}  {5}' -f $case.id, $case.priority, $status, $case.expect, $run.Code, $case.description)
        if ($reasonFailed) {
            Write-Host "        motivo esperado: $($case.expectReason)"
            Write-Host "        salida: $($run.Output)"
        }
        elseif (-not $passed -and $run.Output) { Write-Host "        salida: $($run.Output)" }
    }
}
finally {
    $env:CLAUDE_PROJECT_DIR = $previousProjectDir
    Remove-Item -LiteralPath $sandbox -Recurse -Force -ErrorAction SilentlyContinue
}

$failed = @($results | Where-Object { $_.Status -eq 'FAIL' })
foreach ($group in ($results | Group-Object Priority)) {
    $ok = @($group.Group | Where-Object { $_.Status -eq 'PASS' }).Count
    Write-Host ("Prioridad {0}: {1}/{2} PASS" -f $group.Name, $ok, $group.Count)
}
Write-Host ("Total: {0}/{1} PASS" -f ($results.Count - $failed.Count), $results.Count)
if ($failed.Count -gt 0) { exit 1 }
exit 0
