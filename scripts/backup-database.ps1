# Backs up one Supabase database (live or staging) to Documents\theunsaved-backups.
# Run it yourself in PowerShell. It asks for the connection string (hidden while you paste),
# never saves the password, and keeps the backup off GitHub.
#
#   powershell -ExecutionPolicy Bypass -File scripts\backup-database.ps1 -Name live
#   powershell -ExecutionPolicy Bypass -File scripts\backup-database.ps1 -Name staging

param([Parameter(Mandatory = $true)][ValidateSet('live', 'staging')][string]$Name)

$ErrorActionPreference = 'Stop'
$pgBin = 'C:\Program Files\PostgreSQL\18\bin'
$folder = Join-Path $env:USERPROFILE 'Documents\theunsaved-backups'
New-Item -ItemType Directory -Force $folder | Out-Null
$stamp = Get-Date -Format 'yyyy-MM-dd-HHmm'
$file = Join-Path $folder "$Name-$stamp.dump"

Write-Host "1) Paste the $Name 'Session pooler' connection string exactly as Supabase shows it"
Write-Host "   (leave [YOUR-PASSWORD] in it), then press Enter."
$uri = (Read-Host).Trim()
if ($uri -notmatch '^postgres(ql)?://') { throw 'That does not look like a connection string (it should start with postgresql://).' }
$expected = if ($Name -eq 'live') { 'wfrlkifdlgmlbffumglt' } else { 'crpkzysdtnoomzimibhe' }
if ($uri -notmatch $expected) { throw "That connection string is not the $Name project. Check you copied it from the right project." }
# Take any password out of the string; it is given separately so symbols in it can't break the address.
$uri = $uri -replace '^(postgres(?:ql)?://[^:/@]+):.*@', '$1@'

Write-Host "2) Type or paste the $Name database password, then press Enter. Nothing shows while you type; that is on purpose."
$secure = Read-Host -AsSecureString
$env:PGPASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
$env:PGSSLMODE = 'require'

# Your data (public), accounts (auth), photo records (storage) and the update history.
try {
  # pg_dump's messages arrive as errors in Windows PowerShell; collect them instead of stopping on them.
  $ErrorActionPreference = 'Continue'
  $out = & "$pgBin\pg_dump.exe" --format=custom --no-owner --no-privileges `
    --schema=public --schema=auth --schema=storage --schema=supabase_migrations `
    --file="$file" "$uri" 2>&1
  $code = $LASTEXITCODE
} finally {
  Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
  $ErrorActionPreference = 'Stop'
}
if ($code -ne 0) {
  Write-Host ''
  Write-Host 'The backup failed. Nothing was changed on the database. The reason:' -ForegroundColor Red
  $out | ForEach-Object { Write-Host "  $_" }
  Remove-Item $file -ErrorAction SilentlyContinue
  exit 1
}

# Check the file opens and count what is inside it.
$list = & "$pgBin\pg_restore.exe" --list "$file"
$tables = ($list | Select-String ' TABLE DATA ').Count
$size = [math]::Round((Get-Item $file).Length / 1KB)
Write-Host ''
Write-Host "Done: $file"
Write-Host "Size: $size KB, tables with data: $tables"
