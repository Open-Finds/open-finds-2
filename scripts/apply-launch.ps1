# Applies the 28 launch updates to the LIVE database (December 2026 launch, step 3).
# Run it yourself after the backup. It asks for the live connection string and password
# (the password is hidden and never saved), then applies each update in turn and stops
# at the first problem.
#
#   powershell -ExecutionPolicy Bypass -File scripts\apply-launch.ps1

$ErrorActionPreference = 'Stop'
Write-Host "1) Paste the LIVE 'Session pooler' connection string exactly as Supabase shows it"
Write-Host "   (leave [YOUR-PASSWORD] in it), then press Enter."
$uri = (Read-Host).Trim()
if ($uri -notmatch 'wfrlkifdlgmlbffumglt') { throw 'That is not the live project. Copy the string from the live project.' }
$uri = $uri -replace '^(postgres(?:ql)?://[^:/@]+):.*@', '$1@'

Write-Host '2) Type or paste the LIVE database password, then press Enter (hidden).'
$secure = Read-Host -AsSecureString
$env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
$env:LAUNCH_DB_URI = $uri
try {
  $ErrorActionPreference = 'Continue'
  node "$PSScriptRoot\release-rehearsal\apply-launch.mjs"
} finally {
  Remove-Item Env:PGPASSWORD, Env:LAUNCH_DB_URI -ErrorAction SilentlyContinue
}
