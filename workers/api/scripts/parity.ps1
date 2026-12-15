# Signs in on Render with your account, compares Render and the Worker staging for each read route, then signs out.
# Your password stays hidden; only PASS/DIFF and JSON paths are printed.
$ErrorActionPreference = 'Stop'
$Render = 'https://physiquequest-api.onrender.com/api/auth'
$Origin = @{ Origin = 'https://appassets.androidplatform.net' }
$routes = @('/api/profile', '/api/settings', '/api/progress?metric=weight&limit=365&skip=0', '/api/progress?metric=chest&limit=365&skip=0',
  '/api/progress?metric=waist&limit=365&skip=0', '/api/progress?metric=arms&limit=365&skip=0', '/api/progress?metric=benchPress&limit=365&skip=0', '/api/progress',
  '/api/nutrition', '/api/nutrition/water', '/api/workouts?limit=100', '/api/workouts/summary?timezone=Asia/Manila', '/api/workouts/active',
  "/api/workouts?date=$((Get-Date).ToString('yyyy-MM-dd'))&timezone=Asia/Manila", '/api/sync/snapshots', '/api/sync/dashboard', '/api/sync?resource=workouts', '/api/sync?resource=progress',
  '/api/coach/status', '/api/coach/programs', '/api/coach/personal-exercises', '/api/coach/plan',
  '/api/leaderboard', '/api/leaderboard?period=month', '/api/leaderboard?period=all',
  '/api/activity/state?timezone=Asia/Manila')
$email = Read-Host 'PhysiqueQuest email'
$secure = Read-Host 'Password' -AsSecureString
$password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
Write-Host 'Signing in on Render (may take a minute if it is asleep)...'
$login = Invoke-RestMethod -Method Post -Uri "$Render/session/login" -Headers $Origin -ContentType 'application/json' -Body (@{ email = $email; password = $password } | ConvertTo-Json -Compress) -TimeoutSec 120
$password = $null
$env:PQ_TOKEN = $login.access_token
try { & node (Join-Path $PSScriptRoot 'parity-diff.mjs') @routes }
finally {
  try { Invoke-RestMethod -Method Post -Uri "$Render/logout" -Headers ($Origin + @{ Authorization = "Bearer $($login.access_token)" }) -ContentType 'application/json' -Body '{}' -TimeoutSec 60 | Out-Null; Write-Host 'Signed out.' } catch { Write-Host 'Sign-out failed; the session expires on its own.' }
  Remove-Item Env:PQ_TOKEN
}
