# Sets up the Mobile Approval system on Windows:
# 1. Generates auth token if not set
# 2. Generates VAPID keys
# 3. Configures Claude Code hook in ~/.claude/settings.json

$ErrorActionPreference = "Stop"

$ProjectDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$EnvFile = Join-Path $ProjectDir ".env"
$HookScript = Join-Path $ProjectDir "hook\mobile-approve.ps1"
$ClaudeDir = Join-Path $env:USERPROFILE ".claude"
$ClaudeSettings = Join-Path $ClaudeDir "settings.json"

Write-Host "`n=== Mobile Approval Setup (Windows) ===`n"

# 1. Generate auth token
$envContent = @{}
if (Test-Path $EnvFile) {
    Get-Content $EnvFile | ForEach-Object {
        if ($_ -match "^([^#][^=]+)=(.*)$") {
            $envContent[$Matches[1]] = $Matches[2]
        }
    }
}

if ($envContent.ContainsKey("AUTH_TOKEN")) {
    Write-Host "[ok] Auth token already exists in .env"
    $AuthToken = $envContent["AUTH_TOKEN"]
} else {
    $bytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
    $AuthToken = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
    Add-Content -Path $EnvFile -Value "AUTH_TOKEN=$AuthToken"
    Write-Host "[ok] Generated auth token"
}

# 2. Ensure PORT is set
if (-not $envContent.ContainsKey("PORT")) {
    Add-Content -Path $EnvFile -Value "PORT=3000"
}

# 3. Ensure VAPID email is set
if (-not $envContent.ContainsKey("VAPID_EMAIL")) {
    Add-Content -Path $EnvFile -Value "VAPID_EMAIL=mailto:admin@example.com"
}

# 4. Generate VAPID keys
if ($envContent.ContainsKey("VAPID_PUBLIC_KEY")) {
    Write-Host "[ok] VAPID keys already exist"
} else {
    Write-Host "[..] Generating VAPID keys..."
    & node (Join-Path $ProjectDir "scripts\generate-vapid.js")
    Write-Host "[ok] VAPID keys generated"
}

# 5. Configure Claude Code hook
Write-Host "`n[..] Configuring Claude Code hook..."

if (-not (Test-Path $ClaudeDir)) {
    New-Item -ItemType Directory -Path $ClaudeDir -Force | Out-Null
}

# Hook script loads its own .env, so no need to pass env vars in command
$escapedScript = $HookScript -replace '\\', '\\\\'
$hookCmd = "powershell.exe -ExecutionPolicy Bypass -File `"$escapedScript`""

# Build hook entry
$hookEntry = @{
    hooks = @(
        @{
            type    = "command"
            command = $hookCmd
            timeout = 300
        }
    )
}

if (Test-Path $ClaudeSettings) {
    $settings = Get-Content $ClaudeSettings -Raw | ConvertFrom-Json

    # Check if hook already exists
    $existing = $false
    if ($settings.hooks -and $settings.hooks.PreToolUse) {
        foreach ($entry in $settings.hooks.PreToolUse) {
            foreach ($h in $entry.hooks) {
                if ($h.command -and $h.command -match "mobile-approve") {
                    $existing = $true
                }
            }
        }
    }

    if ($existing) {
        Write-Host "[ok] Hook already configured in settings"
    } else {
        if (-not $settings.hooks) {
            $settings | Add-Member -NotePropertyName "hooks" -NotePropertyValue @{} -Force
        }
        if (-not $settings.hooks.PreToolUse) {
            $settings.hooks | Add-Member -NotePropertyName "PreToolUse" -NotePropertyValue @() -Force
        }
        $settings.hooks.PreToolUse += $hookEntry
        $settings | ConvertTo-Json -Depth 10 | Set-Content $ClaudeSettings
        Write-Host "[ok] Hook added to $ClaudeSettings"
    }
} else {
    $settings = @{
        hooks = @{
            PreToolUse = @($hookEntry)
        }
    }
    $settings | ConvertTo-Json -Depth 10 | Set-Content $ClaudeSettings
    Write-Host "[ok] Created $ClaudeSettings with hook config"
}

Write-Host "`n=== Setup Complete ===`n"
Write-Host "To start the server:"
Write-Host "  cd $ProjectDir"
Write-Host "  npm start"
Write-Host "`nThen scan the QR code on your phone to connect.`n"
