$ErrorActionPreference = 'Continue'
$buffer = New-Object System.IO.MemoryStream
[Console]::OpenStandardInput().CopyTo($buffer)
$raw = [System.Text.Encoding]::UTF8.GetString($buffer.ToArray()).TrimStart([char]0xFEFF)

try { $evt = $raw | ConvertFrom-Json } catch { exit 0 }
if ($null -eq $evt -or $null -eq $evt.tool_input) { exit 0 }

$root = $env:CLAUDE_PROJECT_DIR
if ([string]::IsNullOrWhiteSpace($root)) { $root = Join-Path $PSScriptRoot '..\..' }
$root = [System.IO.Path]::GetFullPath($root).TrimEnd('\', '/')

$file = [string]$evt.tool_input.file_path
if ([string]::IsNullOrWhiteSpace($file)) { exit 0 }
if (-not [System.IO.Path]::IsPathRooted($file)) { $file = $root + '/' + $file }
try { $full = [System.IO.Path]::GetFullPath($file) } catch { exit 0 }
if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { exit 0 }

$norm = $full.Replace('\', '/')
$rootNorm = $root.Replace('\', '/')
if ($norm.ToLowerInvariant().StartsWith($rootNorm.ToLowerInvariant() + '/')) { $rel = $norm.Substring($rootNorm.Length + 1) } else { $rel = $norm }
$leaf = Split-Path -Path $full -Leaf

$issues = New-Object System.Collections.Generic.List[string]

function Add-CommentIssues {
    param([string]$Path, [string]$Relative, [string]$Pattern)
    $lines = @(Get-Content -LiteralPath $Path -Encoding UTF8)
    $found = 0
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match $Pattern) {
            $found++
            if ($found -le 5) { $issues.Add("${Relative}:$($i + 1) contiene un comentario; CLAUDE.md prohibe comentarios en el codigo.") }
        }
    }
}

if ($rel -match '(?i)^backend/.+\.py$') {
    $py = Join-Path $root 'backend\.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $py)) { $py = 'python' }
    $check = 'import ast,sys; ast.parse(open(sys.argv[1], encoding=''utf-8-sig'').read(), sys.argv[1])'
    $out = & $py -c $check $full 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { $issues.Add("Error de sintaxis en ${rel}: $($out.Trim())") }
    Add-CommentIssues -Path $full -Relative $rel -Pattern '^\s*#(?!!)'
}

if ($rel -match '(?i)^frontend/src/.+\.jsx?$') {
    Add-CommentIssues -Path $full -Relative $rel -Pattern '^\s*(//|/\*|\{\s*/\*)'
}

if ($leaf -eq 'package.json' -or $leaf -match '^requirements.*\.txt$') {
    $issues.Add("Se modifico $rel. Cambiar dependencias requiere aprobacion del usuario segun CLAUDE.md.")
}

if ($issues.Count -gt 0) {
    [Console]::Error.WriteLine("post-edit-check encontro problemas:")
    foreach ($issue in $issues) { [Console]::Error.WriteLine(" - $issue") }
    exit 2
}

exit 0
