# verify.ps1: runs every automated gate and prints a clear summary.   Usage: .\verify.ps1
$steps = @(
  @{ Name = "Tests (unit + integration)"; Cmd = "npm.cmd test" },
  @{ Name = "Type check";                 Cmd = "npm.cmd run typecheck" },
  @{ Name = "Lint";                       Cmd = "npm.cmd run lint" },
  @{ Name = "Requirement coverage";       Cmd = "npm.cmd run trace" },
  @{ Name = "Production build";           Cmd = "npm.cmd run build" }
)
$results = @()
foreach ($s in $steps) {
  Write-Host "`n=== $($s.Name) ===" -ForegroundColor Cyan
  Invoke-Expression $s.Cmd
  $ok = ($LASTEXITCODE -eq 0)
  $results += [pscustomobject]@{ Step = $s.Name; Result = $(if ($ok) { "PASS" } else { "FAIL" }) }
}
Write-Host "`n================ SUMMARY ================" -ForegroundColor Yellow
$results | Format-Table -AutoSize
if ($results.Result -contains "FAIL") { Write-Host "Some gates failed. Fix them before submitting." -ForegroundColor Red; exit 1 }
Write-Host "All automated gates passed. Now do the manual checks in docs\VERIFY.md." -ForegroundColor Green
