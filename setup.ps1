# setup.ps1  (run once from the project root in PowerShell:  .\setup.ps1)
# Installs the dependencies declared in package.json and prepares local configuration.
$ErrorActionPreference = "Stop"

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw "Node.js is required. Install Node.js 22.12+, 24.x, or 26+, then run this script again."
}
$nodeVersion = [version]((& node -p "process.versions.node").Trim())
$supportedNode = (($nodeVersion.Major -eq 22) -and ($nodeVersion -ge [version]"22.12.0")) -or ($nodeVersion.Major -eq 24) -or ($nodeVersion.Major -ge 26)
if (-not $supportedNode) {
  throw "Node.js $nodeVersion is not supported. Use Node.js 22.12+, 24.x, or 26+."
}
if (-not (Test-Path package.json)) {
  throw "package.json is missing. Run this script from the Twiggy Genie project root."
}

Write-Host "Installing project dependencies from package.json..." -ForegroundColor Cyan
& npm.cmd install
if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE." }

if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local; Write-Host "Created .env.local. Fill it in (never commit it)." -ForegroundColor Yellow }

foreach ($file in @("restaurants.json", "dishes.json", "intents.json")) {
  $target = Join-Path "data" $file
  $source = Join-Path "twiggy_genie_v1" $file
  if (-not (Test-Path $target) -and (Test-Path $source)) {
    Copy-Item $source $target
    Write-Host "Copied $source to $target." -ForegroundColor Green
  }
}

if (-not (Test-Path "data\restaurants.json") -or -not (Test-Path "data\dishes.json")) {
  Write-Host "The source restaurant/dish datasets are missing from data\. Seeding requires both files; see README.md." -ForegroundColor Yellow
}

Write-Host "`nDone. Fill in .env.local, then run npm.cmd run db:generate, npm.cmd run db:migrate, npm.cmd run seed, and npm.cmd run dev." -ForegroundColor Green
