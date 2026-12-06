$ErrorActionPreference = 'Stop'
$buffer = New-Object System.IO.MemoryStream
[Console]::OpenStandardInput().CopyTo($buffer)
$raw = [System.Text.Encoding]::UTF8.GetString($buffer.ToArray()).TrimStart([char]0xFEFF)

function Stop-ToolCall {
    param([string]$Reason)
    [Console]::Error.WriteLine("Bloqueado por pre-tool-guard: $Reason")
    exit 2
}

try { $evt = $raw | ConvertFrom-Json } catch { Stop-ToolCall 'la entrada del hook no es JSON valido.' }
if ($null -eq $evt) { Stop-ToolCall 'la entrada del hook esta vacia.' }

$root = $env:CLAUDE_PROJECT_DIR
if ([string]::IsNullOrWhiteSpace($root)) { $root = Join-Path $PSScriptRoot '..\..' }
$root = [System.IO.Path]::GetFullPath($root).TrimEnd('\', '/')
$rootNorm = $root.Replace('\', '/').ToLowerInvariant()

function ConvertTo-NormalPath {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { return '' }
    $p = $Path.Trim().Trim('"').Trim("'")
    if ($p -match '^/([a-zA-Z])/(.*)$') { $p = $Matches[1] + ':/' + $Matches[2] }
    if (-not [System.IO.Path]::IsPathRooted($p)) { $p = $root + '/' + $p }
    try { $p = [System.IO.Path]::GetFullPath($p) } catch { }
    return $p.Replace('\', '/').ToLowerInvariant()
}

function Get-RelativePath {
    param([string]$NormalPath)
    if ($NormalPath.StartsWith($rootNorm + '/')) { return $NormalPath.Substring($rootNorm.Length + 1) }
    return $NormalPath
}

function Test-SecretPath {
    param([string]$NormalPath)
    if (-not $NormalPath) { return $false }
    $leaf = ($NormalPath -split '/')[-1]
    if ($leaf -match '\.example$') { return $false }
    if ($leaf -match '^\.env(\..+)?$') { return $true }
    if ($leaf -match '\.env$') { return $true }
    if ($leaf -match '\.(pem|key)$') { return $true }
    if ($leaf -match 'secret' -and $leaf -notmatch '\.(py|pyi|js|jsx|mjs|cjs|ts|tsx|md|ps1|css|html)$') { return $true }
    return $false
}

function Test-ProtectedPath {
    param([string]$NormalPath)
    if (-not $NormalPath) { return $false }
    $rel = Get-RelativePath $NormalPath
    if ($rel -eq '.claude/settings.json') { return $true }
    if ($rel -eq '.claude/settings.local.json') { return $true }
    if ($rel -match '^\.claude/hooks/[^/]+\.ps1$') { return $true }
    return $false
}

$secretSampleNames = @('.env', '.env.local', '.env.test', '.env.production', 'prod.env', 'server.pem', 'server.key', 'client_secret.json', 'secrets.yaml')
$secretSamplePaths = @('.env', 'backend/.env', 'frontend/.env.local', 'backend/.env.test', 'certs/server.pem', 'certs/server.key', 'config/client_secret.json')

function ConvertFrom-Glob {
    param([string]$Glob)
    $sb = New-Object System.Text.StringBuilder
    $depth = 0
    $i = 0
    while ($i -lt $Glob.Length) {
        $tail = $Glob.Substring($i)
        if ($tail.StartsWith('**/')) { [void]$sb.Append('(?:.*/)?'); $i += 3; continue }
        if ($tail.StartsWith('**')) { [void]$sb.Append('.*'); $i += 2; continue }
        $c = [string]$Glob[$i]
        if ($c -eq '*') { [void]$sb.Append('[^/]*') }
        elseif ($c -eq '?') { [void]$sb.Append('[^/]') }
        elseif ($c -eq '{') { [void]$sb.Append('(?:'); $depth++ }
        elseif ($c -eq '}' -and $depth -gt 0) { [void]$sb.Append(')'); $depth-- }
        elseif ($c -eq ',' -and $depth -gt 0) { [void]$sb.Append('|') }
        elseif ($c -eq '[') {
            $end = $Glob.IndexOf(']', $i + 1)
            if ($end -gt $i + 1) {
                $cls = $Glob.Substring($i + 1, $end - $i - 1)
                if ($cls.StartsWith('!')) { $cls = '^' + $cls.Substring(1) }
                [void]$sb.Append('[' + $cls.Replace('\', '\\') + ']')
                $i = $end
            }
            else { [void]$sb.Append('\[') }
        }
        else { [void]$sb.Append([regex]::Escape($c)) }
        $i++
    }
    if ($depth -ne 0) { throw 'glob con llaves sin cerrar' }
    return '^' + $sb.ToString() + '$'
}

function Test-SecretGlob {
    param([string]$Glob)
    foreach ($g in ($Glob -split '\s+')) {
        if (-not $g -or $g.StartsWith('!')) { continue }
        $g = $g.Replace('\', '/').ToLowerInvariant()
        if ($g.StartsWith($rootNorm + '/')) { $g = $g.Substring($rootNorm.Length + 1) }
        $g = $g -replace '^(\./)+', ''
        $g = $g.TrimStart('/')
        if (-not $g) { continue }
        try { $rx = ConvertFrom-Glob $g } catch { return $true }
        if ($g.Contains('/')) { $samples = $secretSamplePaths } else { $samples = $secretSampleNames }
        foreach ($s in $samples) { if ($s -match $rx) { return $true } }
    }
    return $false
}

function Get-WrittenText {
    param($ToolInput)
    $parts = @()
    if ($ToolInput.content) { $parts += [string]$ToolInput.content }
    if ($ToolInput.new_string) { $parts += [string]$ToolInput.new_string }
    if ($ToolInput.edits) { foreach ($e in $ToolInput.edits) { if ($e.new_string) { $parts += [string]$e.new_string } } }
    return ($parts -join "`n")
}

$gitCommandPattern = '(?i)(?<![\w.-])git(?:\.exe)?(?:\s+(?:-[cC]\s+(?:"[^"]*"|''[^'']*''|\S+)|--?[a-z][\w-]*(?:=\S+)?))*\s+([a-z][\w-]*)([^;|&\r\n]*)'
$gitAlwaysBlocked = @('commit', 'commit-tree', 'push', 'merge', 'rebase', 'revert', 'cherry-pick', 'pull', 'am', 'update-ref', 'filter-branch', 'worktree')
$gitBranchReadFlags = '^(-a|--all|-r|--remotes|-v|-vv|--verbose|--show-current|--merged|--no-merged|--contains|--no-contains|--points-at|--sort=\S+|--format=\S+|--color(=\S+)?|--no-color|--column|--no-column|-i|--ignore-case|--abbrev=\S+|--no-abbrev|-l|--list)$'
$gitBranchWriteFlags = '^(-d|--delete|-m|--move|-c|--copy|-f|--force|-u|--set-upstream-to(=\S+)?|--unset-upstream|--edit-description|-t|--track(=\S+)?|--no-track|--create-reflog)$'
$gitBranchValueFlags = '^(--merged|--no-merged|--contains|--no-contains|--points-at|--sort|--format)$'

function Get-GitWriteOperation {
    param([string]$Command)
    foreach ($m in [regex]::Matches($Command, $gitCommandPattern)) {
        $sub = $m.Groups[1].Value.ToLowerInvariant()
        $tokens = @($m.Groups[2].Value.Trim() -split '\s+' | Where-Object { $_ })
        if ($gitAlwaysBlocked -contains $sub) { return $sub }
        if ($sub -eq 'reset') {
            foreach ($t in $tokens) { if ($t -match '^(--hard|--soft|--keep|--merge)$' -or $t -match '^((HEAD|@)[~^]|ORIG_HEAD$|[0-9a-f]{7,40}$)') { return 'reset' } }
        }
        if ($sub -eq 'tag' -and $tokens.Count -gt 0 -and $tokens[0] -notmatch '^(-l|--list|-n\d*)$') { return 'tag' }
        if ($sub -eq 'checkout') {
            foreach ($t in $tokens) { if ($t -cmatch '^(-[bB]\S*|--orphan(=\S+)?)$') { return 'checkout -b' } }
        }
        if ($sub -eq 'switch') {
            foreach ($t in $tokens) { if ($t -cmatch '^(-[cC]\S*|--create(=\S+)?|--force-create(=\S+)?|--orphan(=\S+)?)$') { return 'switch -c' } }
        }
        if ($sub -eq 'branch') {
            $isList = @($tokens | Where-Object { $_ -match '^(-l|--list)$' }).Count -gt 0
            for ($k = 0; $k -lt $tokens.Count; $k++) {
                $t = $tokens[$k]
                if ($t -match $gitBranchWriteFlags) { return 'branch' }
                if ($t -match $gitBranchReadFlags) { continue }
                if ($t.StartsWith('-')) { return 'branch' }
                if ($isList) { continue }
                if ($k -gt 0 -and $tokens[$k - 1] -match $gitBranchValueFlags) { continue }
                return 'branch'
            }
        }
    }
    return $null
}

$credPattern = '(?i)\b[a-z][a-z0-9+.\-]*://[^\s:/@''"$]+:(?!\$)[^\s@/''"]+@'
$envRefPattern = '(?i)(?<![\w.-])[\w.-]*\.env(\.[\w-]+)?(?![\w.-])'
$envCodeRefPattern = '(?i)^(process|import\.meta)\.env(\.[a-z_]\w*)?$'
$keyFilePattern = '(?i)(?<!\$)\b[\w-]+\.(pem|key)\b'
$secretNamePattern = '(?i)\b[\w.-]*secret[\w.-]*\.(json|ya?ml|txt|ini|cfg|conf|toml|xml|properties|env|csv|db|sqlite3?|p12|pfx|crt|cer|der|jks|keystore)\b'
$protectedRefPattern = '(?i)\.claude(?:[\\/]+(?:settings(?:\.local)?\.json|hooks(?![\\/]+tests(?:[\\/]|\b))(?:[\\/]+[^\s''";|]*)?))?[\\/]?(?=$|[\s''";|)&>,])'
$writeVerbPattern = '(?i)(Set-Content|Add-Content|Out-File|Clear-Content|Remove-Item|Move-Item|Rename-Item|Copy-Item|New-Item|Tee-Object|WriteAll|AppendAll|\[IO\.File\]|\[System\.IO\.File\]|\bsc\b|\bac\b|\bni\b|\bdel\b|\berase\b|\brm\b|\brmdir\b|\brd\b|\bmv\b|\bcp\b|\bren\b|\bmove\b|\bcopy\b|\btee\b|\bsed\s+-i|\btruncate\b|>|\bgit\s+(checkout|restore|rm|mv|clean|stash)\b)'

$tool = [string]$evt.tool_name
$in = $evt.tool_input
if ($null -eq $in) { exit 0 }

if (@('Read', 'Edit', 'Write', 'MultiEdit') -contains $tool) {
    $target = ConvertTo-NormalPath ([string]$in.file_path)
    if (Test-SecretPath $target) { Stop-ToolCall "acceso a un archivo con posibles secretos ($($in.file_path))." }
    if ($tool -ne 'Read') {
        if (Test-ProtectedPath $target) { Stop-ToolCall 'la configuracion de hooks esta protegida; solo el usuario puede modificarla.' }
        $text = Get-WrittenText $in
        if ($target -notmatch '\.(example|md)$' -and $text -match $credPattern) { Stop-ToolCall 'el contenido incluye una URL con credenciales literales; usa variables de entorno.' }
    }
    exit 0
}

if ($tool -eq 'Grep') {
    $grepPath = [string]$in.path
    $grepGlob = [string]$in.glob
    if ($grepPath -and (Test-SecretPath (ConvertTo-NormalPath $grepPath))) { Stop-ToolCall "busqueda sobre archivos con posibles secretos ($grepPath)." }
    if ($grepGlob -and (Test-SecretGlob $grepGlob)) { Stop-ToolCall "busqueda sobre archivos con posibles secretos ($grepGlob)." }
    exit 0
}

if (@('Bash', 'PowerShell') -contains $tool) {
    $cmd = [string]$in.command
    $gitOp = Get-GitWriteOperation $cmd
    if ($gitOp) { Stop-ToolCall "'git $gitOp' escribe historial o crea ramas; esas operaciones las realiza el estudiante." }
    foreach ($m in [regex]::Matches($cmd, $envRefPattern)) {
        if ($m.Value -match '(?i)\.example$') { continue }
        if ($m.Value -match $envCodeRefPattern) { continue }
        Stop-ToolCall "el comando menciona un archivo .env ($($m.Value))."
    }
    if ($cmd -match $keyFilePattern) { Stop-ToolCall 'el comando menciona un archivo de clave (.pem o .key).' }
    if ($cmd -match $secretNamePattern) { Stop-ToolCall 'el comando menciona un archivo con posibles secretos.' }
    if ($cmd -match $protectedRefPattern -and $cmd -match $writeVerbPattern) { Stop-ToolCall 'el comando podria modificar la configuracion de hooks, que esta protegida.' }
    if ($cmd -match $credPattern) { Stop-ToolCall 'el comando incluye una URL con credenciales literales.' }
    exit 0
}

exit 0
