# Run the Gorto API so a phone on the same Wi-Fi can reach it.
#
# Binding to 127.0.0.1 (the default) makes the API reachable only from this PC.
# A phone needs it on 0.0.0.0, plus an inbound firewall rule for the port.

$ErrorActionPreference = 'Stop'
$port = 8000

$wifi = Get-NetIPAddress -AddressFamily IPv4 |
    Where-Object { $_.InterfaceAlias -like '*Wi-Fi*' -and $_.IPAddress -notlike '169.254.*' } |
    Select-Object -First 1

if (-not $wifi) { throw 'No Wi-Fi IPv4 address found. Connect to Wi-Fi first.' }

Write-Host "Phone should use: http://$($wifi.IPAddress):$port" -ForegroundColor Green
Write-Host "Set VITE_API_BASE_URL in apps/mobile/.env to match, then rebuild." -ForegroundColor Yellow

# Windows Firewall blocks inbound connections by default, so the phone would
# simply time out. Add the rule once; creating it needs an elevated shell.
$ruleName = 'Gorto API (dev)'
if (-not (Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue)) {
    Write-Host "Adding firewall rule '$ruleName' (needs Administrator)..." -ForegroundColor Yellow
    try {
        New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Protocol TCP `
            -LocalPort $port -Action Allow -Profile Private | Out-Null
        Write-Host 'Firewall rule added.' -ForegroundColor Green
    } catch {
        Write-Warning "Could not add the firewall rule. Re-run this script as Administrator, or allow port $port manually."
    }
}

& "$PSScriptRoot\..\services\api\.venv\Scripts\python.exe" -m uvicorn app.main:app `
    --host 0.0.0.0 --port $port --app-dir "$PSScriptRoot\..\services\api"
