# Claude Code PreToolUse hook — routes approval requests to mobile (Windows)
# Reads JSON from stdin, POSTs to relay server, returns decision JSON

# Load .env file from project directory if env vars not already set
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $ScriptDir
$EnvFile = Join-Path $ProjectDir ".env"

if (Test-Path $EnvFile) {
    Get-Content $EnvFile | ForEach-Object {
        if ($_ -match "^([^#][^=]+)=(.*)$") {
            $key = $Matches[1].Trim()
            $val = $Matches[2].Trim()
            if (-not [Environment]::GetEnvironmentVariable($key)) {
                [Environment]::SetEnvironmentVariable($key, $val)
            }
        }
    }
}

$ServerUrl = if ($env:MOBILE_APPROVE_SERVER) { $env:MOBILE_APPROVE_SERVER } else { "http://localhost:$($env:PORT ?? '3000')" }
$AuthToken = if ($env:MOBILE_APPROVE_TOKEN) { $env:MOBILE_APPROVE_TOKEN } else { $env:AUTH_TOKEN }
$Timeout = if ($env:MOBILE_APPROVE_TIMEOUT) { [int]$env:MOBILE_APPROVE_TIMEOUT } else { 300 }

# Read hook input from stdin
$Input = [Console]::In.ReadToEnd()

# Parse tool name
try {
    $parsed = $Input | ConvertFrom-Json
    $ToolName = $parsed.tool_name
} catch {
    $ToolName = ""
}

# Auto-approve read-only tools locally
$readOnlyTools = @("Read", "Glob", "Grep", "WebSearch", "WebFetch")
if ($readOnlyTools -contains $ToolName) {
    Write-Output '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","permissionDecisionReason":"Auto-approved read-only tool"}}'
    exit 0
}

# Check for auth token
if (-not $AuthToken) {
    Write-Output '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"MOBILE_APPROVE_TOKEN not set, falling back to terminal"}}'
    exit 0
}

# Send to relay server (blocks until mobile responds or timeout)
try {
    $headers = @{
        "Content-Type"  = "application/json"
        "Authorization" = "Bearer $AuthToken"
    }

    $response = Invoke-RestMethod `
        -Uri "$ServerUrl/api/approvals" `
        -Method POST `
        -Headers $headers `
        -Body $Input `
        -TimeoutSec $Timeout `
        -ErrorAction Stop

    $decision = $response.decision
    $reason = $response.reason

    # Validate decision
    if ($decision -notin @("allow", "deny", "ask")) {
        $decision = "ask"
        $reason = "Unexpected response from server, falling back to terminal"
    }
} catch {
    # Server unreachable or timeout — fall back to normal Claude Code prompt
    $decision = "ask"
    $reason = "Mobile approval server unreachable, falling back to terminal"
}

# Output hook response JSON
$output = @{
    hookSpecificOutput = @{
        hookEventName           = "PreToolUse"
        permissionDecision      = $decision
        permissionDecisionReason = $reason
    }
} | ConvertTo-Json -Compress

Write-Output $output
exit 0
