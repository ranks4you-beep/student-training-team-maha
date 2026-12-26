# Classic Outlook only. No password, mailbox token or administrative privilege required.
# Run from the extracted package folder. Respects Windows execution/security policies.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$manifest = Get-Content -LiteralPath (Join-Path $root 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$endpoint = 'https://student-training-team-maha.student-training.workers.dev/api/certificates/outlook-helper'
$receiptPath = Join-Path $root 'sending-receipt.json'
if ($manifest.package_id -notmatch '^[a-f0-9]{32}$' -or $manifest.token -notmatch '^[a-f0-9]{64}$') { throw 'Invalid package.' }
$rows = @($manifest.rows)
if ($rows.Count -lt 1 -or $rows.Count -gt 500) { throw 'Invalid package size.' }
$sender = ([string]$manifest.sender).Trim().ToLowerInvariant()
$outlook = New-Object -ComObject Outlook.Application
$accounts = @($outlook.Session.Accounts | Where-Object { ([string]$_.SmtpAddress).ToLowerInvariant() -eq $sender })
if ($accounts.Count -ne 1) { throw "The specified account ($sender) was not found uniquely in Classic Outlook. Add/sign into the unit account and reopen this package." }
$account = $accounts[0]
# Validate every attachment before a single message can be submitted.
foreach ($row in $rows) {
  if ($row.id -notmatch '^[a-f0-9]{32}$' -or ([string]$row.filename) -match '[\\/:"<>|?*]' -or ([string]$row.filename) -notmatch '\.pdf$') { throw 'Invalid certificate path.' }
  $file = Join-Path (Join-Path (Join-Path $root 'pdf') $row.id) $row.filename
  if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing PDF: $($row.id)" }
}
Write-Host "Sender: $sender"
Write-Host "Course: $($manifest.title)"
Write-Host "Recipients: $($rows.Count)"
foreach ($row in $rows) { Write-Host (" - {0} | {1}" -f $row.name,$row.email) }
if ((Read-Host 'Type SEND to submit these individual messages via Classic Outlook; any other input cancels') -cne 'SEND') { Write-Host 'Cancelled. No mail submitted.'; exit 0 }
$results = @()
if (Test-Path -LiteralPath $receiptPath) {
  $old = Get-Content -LiteralPath $receiptPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($old.package_id -ne $manifest.package_id) { throw 'Receipt belongs to a different package.' }
  $results = @($old.results | Where-Object { $_ })
}
function Save-Receipt {
  $doc = @{package_id=$manifest.package_id; results=@($results); generated_at=[DateTime]::UtcNow.ToString('o')}
  $tmp = "$receiptPath.tmp"
  $doc | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $tmp -Encoding UTF8
  Move-Item -LiteralPath $tmp -Destination $receiptPath -Force
}
function Call-Server($payload) {
  $payload.package_id=$manifest.package_id
  $payload.token=$manifest.token
  Invoke-RestMethod -Uri $endpoint -Method Post -ContentType 'application/json' -Body ($payload | ConvertTo-Json -Compress) -TimeoutSec 30
}
# Retry reporting only; never retry sending already claimed/uncertain messages.
foreach ($existing in $results) {
  try { Call-Server @{action='report';row_id=$existing.id;status=$existing.status} | Out-Null } catch { Write-Warning 'A prior result could not be synchronized; import the receipt later.' }
}
foreach ($row in $rows) {
  if (@($results | Where-Object { $_.id -eq $row.id }).Count) { continue }
  $file = Join-Path (Join-Path (Join-Path $root 'pdf') $row.id) $row.filename
  $checksum = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
  try {
    $authorized = Call-Server @{action='claim';row_id=$row.id;sender=$sender;sha256=$checksum}
  } catch {
    Write-Warning "Not sent: $($row.id) (expired, already claimed, unavailable or connection error)."
    continue
  }
  $status = 'failed'
  $attempted = $false
  try {
    if (($authorized.filename -cne $row.filename) -or ($authorized.email -cne $row.email) -or ($authorized.sender -cne $sender)) { throw 'Package details changed.' }
    $mail = $outlook.CreateItem(0)
    $mail.SendUsingAccount = $account
    if (([string]$mail.SendUsingAccount.SmtpAddress).ToLowerInvariant() -ne $sender) { throw "Unable to verify the sender account." }
    $null = $mail.Recipients.Add([string]$authorized.email)
    if (-not $mail.Recipients.ResolveAll()) { throw 'Recipient could not be resolved.' }
    $mail.Subject = ('شهادة حضور دورة / Training attendance certificate - ' + ([string]$authorized.title -replace '[\r\n]',' '))
    $mail.Body = "عزيزي/عزيزتي $($authorized.name)،`r`nمرفق شهادة حضور دورة $($authorized.title).`r`nوحدة الدعم والتدريب الطلابي`r`n`r`nDear $($authorized.name),`r`nPlease find attached your attendance certificate for $($authorized.title).`r`nStudent Training and Support Unit"
    $null = $mail.Attachments.Add($file)
    $attempted = $true
    $mail.Send()
    $status = 'submitted'
    Write-Host "Submitted to Outlook: $($authorized.email)"
  } catch {
    if ($attempted) { $status = 'review' }
    Write-Warning "$status : $($row.id). Check Outlook before any retry."
  }
  $results += @{id=$row.id;status=$status}
  Save-Receipt
  try { Call-Server @{action='report';row_id=$row.id;status=$status} | Out-Null } catch { Write-Warning 'Report could not sync. Import sending-receipt.json in the platform.' }
}
Save-Receipt
Write-Host 'Finished. Submitted means handed to Outlook, not confirmed delivery. Check Sent Items and Outbox.'
Write-Host "Receipt: $receiptPath"
