$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'

function Test-ApiReady {
    try {
        $r = Invoke-RestMethod -Uri 'http://localhost:5000/api/health' -TimeoutSec 3
        return ($r.success -eq $true -and $r.message -eq 'CraftFlow API is running')
    } catch { return $false }
}

function Test-UpdatedFrontend {
    try {
        # Vite serves transformed source in development: check the live production
        # route component and a real PNG, not just a response from any local site.
        $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:5173/src/pages/dashboard/DashboardPage.jsx' -TimeoutSec 3
        if ($r.StatusCode -ne 200 -or $r.Content -notmatch 'dashboard-still-life\.png') { return $false }
        $a = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:5173/images/craftflow-watercolor/dashboard-still-life.png' -Method Head -TimeoutSec 3
        return ($a.StatusCode -eq 200 -and ($a.Headers['Content-Type'] -match 'image/png'))
    } catch { return $false }
}

function Test-Listening([int]$port) {
    try {
        $listeners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction Stop)
        if ($listeners.Count -gt 0) { return $true }
    } catch { }
    $c = New-Object System.Net.Sockets.TcpClient
    try {
        $t = $c.ConnectAsync('localhost', $port)
        return ($t.Wait(750) -and $c.Connected)
    } catch { return $false }
    finally { $c.Dispose() }
}

function Wait-For([scriptblock]$test, [int]$seconds) {
    $until = (Get-Date).AddSeconds($seconds)
    do {
        if (& $test) { return $true }
        Start-Sleep -Milliseconds 800
    } while ((Get-Date) -lt $until)
    return $false
}

function Ensure-Dependencies([string]$dir, [string[]]$requiredFiles) {
    $ready = $true
    foreach ($relative in $requiredFiles) {
        if (-not (Test-Path -LiteralPath (Join-Path $dir $relative) -PathType Leaf)) { $ready = $false }
    }
    if ($ready) { return }
    Write-Host "Installing dependencies in $dir (first-time setup)..."
    Push-Location -LiteralPath $dir
    try {
        & npm.cmd ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw "npm install failed in $dir. Check the installation message above." }
    } finally { Pop-Location }
}

try {
    Write-Host "Starting CraftFlow from $root" -ForegroundColor Cyan
    if (-not (Get-Command node.exe -ErrorAction SilentlyContinue) -or
        -not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
        throw 'Node.js and npm are required. Install Node.js LTS, then double-click START_CRAFTFLOW.cmd again.'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $backend '.env') -PathType Leaf)) {
        throw 'The existing backend .env is missing. Use UPDATE_AND_START.cmd with your original project to preserve its settings.'
    }
    Ensure-Dependencies -dir $backend -requiredFiles @('node_modules\express\package.json','node_modules\mongoose\package.json','node_modules\multer\package.json')
    Ensure-Dependencies -dir $frontend -requiredFiles @('node_modules\.bin\vite.cmd','node_modules\react\package.json','node_modules\@vitejs\plugin-react\package.json')
    
    if (Test-ApiReady) {
        Write-Host 'CraftFlow backend is already running on port 5000.' -ForegroundColor Green
    } else {
        if (Test-Listening 5000) { throw 'Port 5000 is occupied by a different or unhealthy server. Close that server and try again.' }
        # Try starting the standard local MongoDB Windows service only for a local URI.
        $localMongo = (Get-Content -LiteralPath (Join-Path $backend '.env') | Where-Object { $_ -match '^\s*MONGO_URI\s*=.*(?:localhost|127\.0\.0\.1)' })
        if ($localMongo) {
            $mongo = Get-Service -Name 'MongoDB' -ErrorAction SilentlyContinue
            if ($mongo -and $mongo.Status -ne 'Running') {
                try { Start-Service -Name 'MongoDB' -ErrorAction Stop }
                catch { Write-Host 'MongoDB service could not be started automatically. If the backend reports a database error, start MongoDB in Windows Services.' -ForegroundColor Yellow }
            }
        }
        Write-Host 'Starting the backend (keep its terminal window open)...'
        # Visible interactive terminals let the user see startup errors and stop the servers.
        Start-Process -FilePath $env:ComSpec -ArgumentList '/d','/k','npm start' -WorkingDirectory $backend -WindowStyle Normal
        if (-not (Wait-For { Test-ApiReady } 55)) {
            throw 'Backend did not become ready. Check the backend terminal for the MongoDB or configuration error; then run START_CRAFTFLOW.cmd again.'
        }
        Write-Host 'CraftFlow backend is ready.' -ForegroundColor Green
    }

    if (Test-UpdatedFrontend) {
        Write-Host 'The updated frontend is already running.' -ForegroundColor Green
    } else {
        if (Test-Listening 5173) {
            # Give an existing Vite dev server a moment to hot-update the copied files.
            if (-not (Wait-For { Test-UpdatedFrontend } 8)) {
                throw 'Port 5173 is serving an older or different frontend. Close that frontend terminal, then double-click START_CRAFTFLOW.cmd in the original CraftFlow folder.'
            }
        } else {
            Write-Host 'Starting the updated frontend (keep its terminal window open)...'
            Start-Process -FilePath $env:ComSpec -ArgumentList '/d','/k','npm run dev' -WorkingDirectory $frontend -WindowStyle Normal
            if (-not (Wait-For { Test-UpdatedFrontend } 55)) {
                throw 'Frontend did not serve the updated Dashboard. Check the frontend terminal for the error.'
            }
        }
    }
    Write-Host 'CraftFlow is ready. Opening your redesigned Dashboard...' -ForegroundColor Green
    Start-Process 'http://localhost:5173/dashboard'
    Write-Host 'Sign in using your existing account. Keep the server terminals open.'
    exit 0
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
