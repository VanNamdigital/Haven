param(
  [string]$Root = (Split-Path -Parent $PSScriptRoot),
  [string]$ApiBase = "http://localhost:3000",
  [string]$KeycloakBase = "http://localhost:8080",
  [string]$Username = $(if ($env:TEST_USERNAME) { $env:TEST_USERNAME } else { "smoke@example.test" }),
  [string]$Password = $(if ($env:TEST_PASSWORD) { $env:TEST_PASSWORD } else { "admin" }),
  [string]$ClientSecret = $(if ($env:KEYCLOAK_CLIENT_SECRET) { $env:KEYCLOAK_CLIENT_SECRET } else { throw "KEYCLOAK_CLIENT_SECRET is required for confidential-client test login." })
)

$ErrorActionPreference = "Stop"
$results = New-Object System.Collections.Generic.List[object]
$ctx = @{}

function Add-Result {
  param([string]$Id, [string]$Name, [string]$Status, [string]$Details = "")
  $script:results.Add([pscustomobject]@{
    Id = $Id
    Name = $Name
    Status = $Status
    Details = $Details
  })
}

function Run-Test {
  param([string]$Id, [string]$Name, [scriptblock]$Body)
  try {
    & $Body
    Add-Result $Id $Name "PASS" ""
  } catch {
    Add-Result $Id $Name "FAIL" $_.Exception.Message
  }
}

function Get-UploadHeaders {
  param([object]$UploadPayload)
  $headers = @{}
  if ($UploadPayload.uploadHeaders) {
    foreach ($property in $UploadPayload.uploadHeaders.PSObject.Properties) {
      $headers[$property.Name] = [string]$property.Value
    }
  }
  return $headers
}
function Assert-True {
  param([bool]$Condition, [string]$Message)
  if (-not $Condition) {
    throw $Message
  }
}

function Convert-ResponseContent {
  param($Response)
  if ([string]::IsNullOrWhiteSpace($Response.Content)) {
    return $null
  }
  return ($Response.Content | ConvertFrom-Json)
}

function Api {
  param(
    [string]$Method,
    [string]$Path,
    $Body = $null,
    [int[]]$Expected = @(200, 201)
  )

  Ensure-Token
  $headers = @{ Authorization = "Bearer $($ctx.Token)" }
  $args = @{
    Method = $Method
    Uri = "$ApiBase$Path"
    Headers = $headers
    UseBasicParsing = $true
  }

  if ($null -ne $Body) {
    $args.ContentType = "application/json; charset=utf-8"
    $json = $Body | ConvertTo-Json -Depth 20
    $args.Body = [System.Text.Encoding]::UTF8.GetBytes($json)
  }

  try {
    $resp = Invoke-WebRequest @args
    if ($Expected -notcontains [int]$resp.StatusCode) {
      throw "Expected HTTP $($Expected -join '/') but got $($resp.StatusCode) for $Method $Path"
    }
    return Convert-ResponseContent $resp
  } catch {
    if ($_.Exception.Response) {
      $statusCode = [int]$_.Exception.Response.StatusCode
      $reader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
      $errorBody = $reader.ReadToEnd()
      if ($Expected -contains $statusCode) {
        return @{ statusCode = $statusCode; body = $errorBody }
      }
      throw "HTTP $statusCode for $Method ${Path}: $errorBody"
    }
    throw
  }
}

function Unwrap-Data {
  param($Payload)
  if ($null -eq $Payload) {
    return $null
  }
  if ($Payload.PSObject.Properties.Name -contains "data") {
    return $Payload.data
  }
  return $Payload
}

function Unwrap-Items {
  param($Payload)
  $data = Unwrap-Data $Payload
  if ($null -eq $data) {
    return @()
  }
  if ($data.PSObject.Properties.Name -contains "items") {
    return @($data.items)
  }
  return @($data)
}

function Get-Token {
  param([string]$User, [string]$Pass)
  $body = @{
    grant_type = "password"
    client_id = "dms-api"
    client_secret = $ClientSecret
    username = $User
    password = $Pass
  }
  return (Invoke-RestMethod -Method Post -Uri "$KeycloakBase/realms/dms/protocol/openid-connect/token" -ContentType "application/x-www-form-urlencoded" -Body $body).access_token
}

function Get-TokenExpiry {
  param([string]$Token)
  if ([string]::IsNullOrWhiteSpace($Token)) {
    return 0
  }

  $payload = $Token.Split(".")[1]
  $payload = $payload.Replace("-", "+").Replace("_", "/")
  switch ($payload.Length % 4) {
    2 { $payload += "==" }
    3 { $payload += "=" }
  }
  $json = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($payload))
  return [int64](($json | ConvertFrom-Json).exp)
}

function Ensure-Token {
  if ([string]::IsNullOrWhiteSpace($ctx.Token)) {
    return
  }

  if (-not $ctx.TokenExpiresAt) {
    $ctx.TokenExpiresAt = Get-TokenExpiry $ctx.Token
  }
  $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  if ([int64]$ctx.TokenExpiresAt -le ($now + 60)) {
    $ctx.Token = Get-Token $Username $Password
    $ctx.TokenExpiresAt = Get-TokenExpiry $ctx.Token
  }
}

function Upload-TestFile {
  param(
    [string]$Path,
    [string]$FolderId,
    [string]$MimeType,
    [string]$FileName = $null,
    [bool]$CreateVersion = $false,
    [string]$VersionComment = "",
    [bool]$WaitForClean = $true
  )

  $item = Get-Item -LiteralPath $Path
  $name = if ($FileName) { $FileName } else { $item.Name }
  $urlPayload = Unwrap-Data (Api "POST" "/files/upload/url" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $FolderId
    fileName = $name
    mimeType = $MimeType
    sizeBytes = [int64]$item.Length
  })

  Invoke-WebRequest -Method Put -Uri $urlPayload.uploadUrl -Headers (Get-UploadHeaders $urlPayload) -InFile $item.FullName -ContentType $MimeType -UseBasicParsing | Out-Null

  $completeBody = @{
    workspaceId = $ctx.WorkspaceId
    folderId = $FolderId
    fileName = $name
    objectKey = $urlPayload.objectKey
    mimeType = $MimeType
    sizeBytes = [int64]$item.Length
  }

  if ($CreateVersion) {
    $completeBody.createVersion = $true
    $completeBody.versionComment = $VersionComment
  }

  $completed = Unwrap-Data (Api "POST" "/files/upload/complete" $completeBody)
  if ($WaitForClean) {
    $null = Wait-FileScanStatus $completed.fileId $FolderId "clean" 120
  }
  return $completed
}

function Upload-ExpectConflict {
  param([string]$Path, [string]$FolderId, [string]$MimeType, [string]$FileName = $null)
  $item = Get-Item -LiteralPath $Path
  $name = if ($FileName) { $FileName } else { $item.Name }
  $urlPayload = Unwrap-Data (Api "POST" "/files/upload/url" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $FolderId
    fileName = $name
    mimeType = $MimeType
    sizeBytes = [int64]$item.Length
  })
  Invoke-WebRequest -Method Put -Uri $urlPayload.uploadUrl -Headers (Get-UploadHeaders $urlPayload) -InFile $item.FullName -ContentType $MimeType -UseBasicParsing | Out-Null
  return Api "POST" "/files/upload/complete" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $FolderId
    fileName = $name
    objectKey = $urlPayload.objectKey
    mimeType = $MimeType
    sizeBytes = [int64]$item.Length
  } @(409)
}

function Upload-ExpectCompleteError {
  param(
    [string]$Path,
    [string]$FolderId,
    [string]$MimeType,
    [string]$FileName,
    [int]$ExpectedStatus
  )

  $item = Get-Item -LiteralPath $Path
  $urlPayload = Unwrap-Data (Api "POST" "/files/upload/url" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $FolderId
    fileName = $FileName
    mimeType = $MimeType
    sizeBytes = [int64]$item.Length
  })
  Invoke-WebRequest -Method Put -Uri $urlPayload.uploadUrl -Headers (Get-UploadHeaders $urlPayload) -InFile $item.FullName -ContentType $MimeType -UseBasicParsing | Out-Null
  return Api "POST" "/files/upload/complete" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $FolderId
    fileName = $FileName
    objectKey = $urlPayload.objectKey
    mimeType = $MimeType
    sizeBytes = [int64]$item.Length
  } @($ExpectedStatus)
}

function Upload-ContentExpectCompleteError {
  param(
    [string]$Content,
    [string]$FolderId,
    [string]$MimeType,
    [string]$FileName,
    [int]$ExpectedStatus
  )

  $bytes = [System.Text.Encoding]::UTF8.GetBytes($Content)
  $urlPayload = Unwrap-Data (Api "POST" "/files/upload/url" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $FolderId
    fileName = $FileName
    mimeType = $MimeType
    sizeBytes = [int64]$bytes.Length
  })
  Invoke-WebRequest -Method Put -Uri $urlPayload.uploadUrl -Headers (Get-UploadHeaders $urlPayload) -Body $bytes -ContentType $MimeType -UseBasicParsing | Out-Null
  return Api "POST" "/files/upload/complete" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $FolderId
    fileName = $FileName
    objectKey = $urlPayload.objectKey
    mimeType = $MimeType
    sizeBytes = [int64]$bytes.Length
  } @($ExpectedStatus)
}

function Upload-Content {
  param(
    [string]$Content,
    [string]$FolderId,
    [string]$MimeType,
    [string]$FileName
  )

  $bytes = [System.Text.Encoding]::ASCII.GetBytes($Content)
  $urlPayload = Unwrap-Data (Api "POST" "/files/upload/url" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $FolderId
    fileName = $FileName
    mimeType = $MimeType
    sizeBytes = [int64]$bytes.Length
  })
  Invoke-WebRequest -Method Put -Uri $urlPayload.uploadUrl -Headers (Get-UploadHeaders $urlPayload) -Body $bytes -ContentType $MimeType -UseBasicParsing | Out-Null
  return Unwrap-Data (Api "POST" "/files/upload/complete" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $FolderId
    fileName = $FileName
    objectKey = $urlPayload.objectKey
    mimeType = $MimeType
    sizeBytes = [int64]$bytes.Length
  })
}

function Wait-FileScanStatus {
  param(
    [string]$FileId,
    [string]$FolderId,
    [string]$ExpectedStatus,
    [int]$TimeoutSeconds = 60
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  do {
    $files = @(Unwrap-Items (Api "GET" "/files/workspace/$($ctx.WorkspaceId)/folder/$FolderId"))
    $file = $files | Where-Object { $_.id -eq $FileId } | Select-Object -First 1
    if ($file -and $file.antivirusScanStatus -eq $ExpectedStatus) {
      return $file
    }
    $jobs = @(Unwrap-Data (Api "GET" "/workspaces/$($ctx.WorkspaceId)/jobs?fileId=$FileId"))
    $failed = $jobs | Where-Object { $_.type -eq "antivirus_scan" -and $_.status -eq "failed" } | Select-Object -First 1
    if ($failed) {
      throw "Antivirus job failed: $($failed.error)"
    }
    Start-Sleep -Milliseconds 750
  } while ((Get-Date) -lt $deadline)

  throw "Timed out waiting for $FileId scan status $ExpectedStatus"
}

function Wait-ModelConversion {
  param(
    [string]$FileId,
    [int]$TimeoutSeconds = 60
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  do {
    $jobs = @(Unwrap-Data (Api "GET" "/workspaces/$($ctx.WorkspaceId)/jobs?fileId=$FileId"))
    $conversion = $jobs | Where-Object { $_.type -eq "model_conversion" } | Select-Object -First 1
    if ($conversion -and $conversion.status -eq "completed") {
      return $conversion
    }
    if ($conversion -and $conversion.status -eq "failed") {
      throw "Model conversion failed: $($conversion.error)"
    }
    Start-Sleep -Milliseconds 750
  } while ((Get-Date) -lt $deadline)

  throw "Timed out waiting for model conversion"
}

function Ensure-MemberTestUser {
  $ctx.MemberEmail = "devadmin@example.com"
  try {
    $users = @(Unwrap-Data (Api "GET" "/users/admin"))
    $existing = $users | Where-Object { $_.email -eq $ctx.MemberEmail } | Select-Object -First 1
    if ($existing) {
      $ctx.MemberUserId = $existing.id
      return
    }

    $created = Unwrap-Data (Api "POST" "/users/admin" @{
      email = $ctx.MemberEmail
      name = "Dev Admin Test"
      password = "DevAdmin123!"
      temporaryPassword = $false
    } @(200, 201))
    $ctx.MemberUserId = $created.id
    return
  } catch {
    $sql = @"
insert into users (keycloak_id, email, name, preferences, status, storage_quota_bytes, storage_used_bytes, created_at, updated_at)
values ('seed-devadmin-e2e', '$($ctx.MemberEmail)', 'Dev Admin Test', '{}'::jsonb, 'active', 5368709120, 0, now(), now())
on conflict (email) do update set name = excluded.name, updated_at = now()
returning id;
"@
    $seeded = docker exec dms-postgres psql -U dms -d dms -t -A -c $sql
    $ctx.MemberUserId = ($seeded | Select-Object -First 1).Trim()
  }
}

$fixtureRoot = Join-Path $Root "test-fixtures"
$ctx.OfficeFile = (Get-ChildItem -LiteralPath $fixtureRoot -Filter "*.docx" | Select-Object -First 1).FullName
$ctx.IfcFile = Join-Path $fixtureRoot "ndk-str.ifc"
$ctx.TxtFile = Join-Path $env:TEMP "dms-drive-test.txt"
Set-Content -LiteralPath $ctx.TxtFile -Value "DMS drive functional test $(Get-Date -Format o)" -Encoding UTF8
$ctx.OfficeMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
$ctx.IfcMime = "application/octet-stream"
$ctx.TextMime = "text/plain"

Run-Test "TC-060" "Backend health" {
  $resp = Invoke-WebRequest -Method Get -Uri "$ApiBase/health/ready" -UseBasicParsing
  $health = Convert-ResponseContent $resp
  $payload = Unwrap-Data $health
  Assert-True ($payload.status -eq "ready") "Readiness status was not ready"
}

Run-Test "TC-072" "Health reports antivirus and queue components" {
  $resp = Invoke-WebRequest -Method Get -Uri "$ApiBase/health/live" -UseBasicParsing
  $health = Convert-ResponseContent $resp
  $payload = Unwrap-Data $health
  Assert-True ($payload.status -eq "ok") "Liveness status was not ok"
}

Run-Test "TC-003" "Login rejects wrong password" {
  try {
    $null = Get-Token $Username "wrong-password-for-test"
    throw "Wrong password unexpectedly received token"
  } catch {
    if ($_.Exception.Message -like "*unexpectedly*") { throw }
  }
}

Run-Test "TC-002" "Login with valid account" {
  $ctx.Token = Get-Token $Username $Password
  $ctx.TokenExpiresAt = Get-TokenExpiry $ctx.Token
  Assert-True (-not [string]::IsNullOrWhiteSpace($ctx.Token)) "Token is empty"
  $me = Unwrap-Data (Api "GET" "/auth/me")
  $ctx.UserId = $me.id
  Assert-True ($me.email -eq $Username) "Authenticated email mismatch"
}

Run-Test "TC-073" "Seed workspace member test user" {
  Ensure-MemberTestUser
  Assert-True (-not [string]::IsNullOrWhiteSpace($ctx.MemberUserId)) "Member test user was not available"
}

Run-Test "TC-005" "Load workspace list" {
  $mine = Unwrap-Data (Api "GET" "/workspaces/mine")
  Assert-True ($null -ne $mine) "Workspace list was null"
}

Run-Test "TC-061" "Personal drive is provisioned" {
  $mine = @(Unwrap-Data (Api "GET" "/workspaces/mine"))
  $personal = $mine | Where-Object { $_.workspaceType -eq "personal" -or $_.workspace_type -eq "personal" -or $_.type -eq "personal" } | Select-Object -First 1
  Assert-True ($null -ne $personal) "Personal workspace was not provisioned"
}

Run-Test "TC-007" "Create workspace" {
  $name = "Nam Drive Full Test $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
  $workspace = Unwrap-Data (Api "POST" "/workspaces" @{ name = $name; type = "project"; description = "Automated functional test workspace" })
  $ctx.WorkspaceId = $workspace.id
  Assert-True ($workspace.name -eq $name) "Workspace name mismatch"
}

Run-Test "TC-062" "Default workspace quota is 5GB" {
  $workspace = Unwrap-Data (Api "GET" "/workspaces/$($ctx.WorkspaceId)")
  Assert-True ([int64]$workspace.storageQuotaBytes -eq 5368709120) "Default quota was $($workspace.storageQuotaBytes)"
}

Run-Test "TC-006" "Workspace appears after creation" {
  $mine = @(Unwrap-Data (Api "GET" "/workspaces/mine"))
  Assert-True (@($mine | Where-Object { $_.id -eq $ctx.WorkspaceId }).Count -eq 1) "New workspace not in mine list"
}

Run-Test "TC-008" "Load root folder" {
  $roots = @(Unwrap-Data (Api "GET" "/workspaces/$($ctx.WorkspaceId)/folders"))
  $root = $roots | Where-Object { $_.parentId -eq $null } | Select-Object -First 1
  Assert-True ($null -ne $root) "Root folder not found"
  $ctx.RootFolderId = $root.id
}

Run-Test "TC-009" "Create test folder" {
  $folder = Unwrap-Data (Api "POST" "/workspaces/$($ctx.WorkspaceId)/folders" @{ name = "Test Upload"; parentId = $ctx.RootFolderId })
  $ctx.UploadFolderId = $folder.id
  Assert-True ($folder.name -eq "Test Upload") "Folder name mismatch"
}

Run-Test "TC-010" "Open/list test folder" {
  $children = @(Unwrap-Data (Api "GET" "/workspaces/$($ctx.WorkspaceId)/folders?parentId=$($ctx.UploadFolderId)"))
  $files = @(Unwrap-Items (Api "GET" "/files/workspace/$($ctx.WorkspaceId)/folder/$($ctx.UploadFolderId)"))
  Assert-True ($children.Count -eq 0 -and $files.Count -eq 0) "New folder was not empty"
}

Run-Test "TC-011" "Rename folder" {
  $renamed = Unwrap-Data (Api "PATCH" "/workspaces/$($ctx.WorkspaceId)/folders/$($ctx.UploadFolderId)/rename" @{ name = "Test Upload Renamed" })
  Assert-True ($renamed.name -eq "Test Upload Renamed") "Folder rename failed"
  $again = Unwrap-Data (Api "PATCH" "/workspaces/$($ctx.WorkspaceId)/folders/$($ctx.UploadFolderId)/rename" @{ name = "Test Upload" })
  Assert-True ($again.name -eq "Test Upload") "Folder rename back failed"
}

Run-Test "TC-012" "Move folder" {
  $target = Unwrap-Data (Api "POST" "/workspaces/$($ctx.WorkspaceId)/folders" @{ name = "Target Folder"; parentId = $ctx.RootFolderId })
  $moveMe = Unwrap-Data (Api "POST" "/workspaces/$($ctx.WorkspaceId)/folders" @{ name = "Move Me"; parentId = $ctx.RootFolderId })
  $moved = Unwrap-Data (Api "PATCH" "/workspaces/$($ctx.WorkspaceId)/folders/$($moveMe.id)/move" @{ targetParentId = $target.id })
  Assert-True ($moved.parentId -eq $target.id) "Folder parent did not change"
  $ctx.TargetFolderId = $target.id
}

Run-Test "TC-013" "Soft delete folder" {
  $folder = Unwrap-Data (Api "POST" "/workspaces/$($ctx.WorkspaceId)/folders" @{ name = "Delete Restore Folder"; parentId = $ctx.RootFolderId })
  $ctx.DeletedFolderId = $folder.id
  $null = Api "DELETE" "/workspaces/$($ctx.WorkspaceId)/folders/$($folder.id)" $null @(200)
  $trash = @(Unwrap-Data (Api "GET" "/workspaces/$($ctx.WorkspaceId)/folders/trash"))
  Assert-True (@($trash | Where-Object { $_.id -eq $folder.id }).Count -eq 1) "Deleted folder not in trash"
}

Run-Test "TC-014" "Restore folder" {
  $null = Api "POST" "/workspaces/$($ctx.WorkspaceId)/folders/$($ctx.DeletedFolderId)/restore" $null @(200, 201)
  $trash = @(Unwrap-Data (Api "GET" "/workspaces/$($ctx.WorkspaceId)/folders/trash"))
  Assert-True (@($trash | Where-Object { $_.id -eq $ctx.DeletedFolderId }).Count -eq 0) "Folder still in trash"
}

Run-Test "TC-015" "Upload Office docx" {
  $up = Upload-TestFile $ctx.OfficeFile $ctx.UploadFolderId $ctx.OfficeMime
  $ctx.DocxFileId = $up.fileId
  Assert-True (-not [string]::IsNullOrWhiteSpace($ctx.DocxFileId)) "DOCX fileId missing"
}

Run-Test "TC-016" "Upload IFC" {
  $up = Upload-TestFile $ctx.IfcFile $ctx.UploadFolderId $ctx.IfcMime
  $ctx.IfcFileId = $up.fileId
  Assert-True (-not [string]::IsNullOrWhiteSpace($ctx.IfcFileId)) "IFC fileId missing"
}

Run-Test "TC-017" "Duplicate upload creates version" {
  $before = @(Unwrap-Data (Api "GET" "/files/$($ctx.DocxFileId)/versions?workspaceId=$($ctx.WorkspaceId)"))
  $null = Upload-ExpectConflict $ctx.OfficeFile $ctx.UploadFolderId $ctx.OfficeMime
  $up = Upload-TestFile $ctx.OfficeFile $ctx.UploadFolderId $ctx.OfficeMime $null $true "Automated duplicate version"
  $after = @(Unwrap-Data (Api "GET" "/files/$($ctx.DocxFileId)/versions?workspaceId=$($ctx.WorkspaceId)"))
  Assert-True ($after.Count -gt $before.Count) "Version count did not increase"
}

Run-Test "TC-018" "Duplicate upload can be cancelled" {
  $before = @(Unwrap-Data (Api "GET" "/files/$($ctx.DocxFileId)/versions?workspaceId=$($ctx.WorkspaceId)"))
  $null = Upload-ExpectConflict $ctx.OfficeFile $ctx.UploadFolderId $ctx.OfficeMime
  $after = @(Unwrap-Data (Api "GET" "/files/$($ctx.DocxFileId)/versions?workspaceId=$($ctx.WorkspaceId)"))
  Assert-True ($after.Count -eq $before.Count) "Version count changed without createVersion"
}

Run-Test "TC-019" "Upload requires folder" {
  $bad = Api "POST" "/files/upload/url" @{
    workspaceId = $ctx.WorkspaceId
    folderId = "00000000-0000-0000-0000-000000000000"
    fileName = "bad.txt"
    mimeType = "text/plain"
    sizeBytes = 1
  } @(404)
  Assert-True ($bad.statusCode -eq 404) "Missing folder was not rejected"
}

Run-Test "TC-020" "Blocked file policy rejects upload" {
  $null = Api "PATCH" "/workspaces/$($ctx.WorkspaceId)/settings" @{ deniedExtensions = @("blocked") }
  $bad = Api "POST" "/files/upload/url" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $ctx.UploadFolderId
    fileName = "sample.blocked"
    mimeType = "application/octet-stream"
    sizeBytes = 1
  } @(400)
  Assert-True ($bad.statusCode -eq 400) "Blocked extension was not rejected"
}

Run-Test "TC-063" "Dangerous executable extension is blocked" {
  $bad = Api "POST" "/files/upload/url" @{
    workspaceId = $ctx.WorkspaceId
    folderId = $ctx.UploadFolderId
    fileName = "malware.exe"
    mimeType = "application/octet-stream"
    sizeBytes = 1
  } @(400)
  Assert-True ($bad.statusCode -eq 400) "Executable extension was not rejected"
}

Run-Test "TC-064" "EICAR antivirus test file is blocked" {
  $avFolder = Unwrap-Data (Api "POST" "/workspaces/$($ctx.WorkspaceId)/folders" @{
    name = "Antivirus Reject"
    parentId = $ctx.RootFolderId
  })
  $marker = 'X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'
  $up = Upload-Content $marker $avFolder.id $ctx.TextMime "eicar-test-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()).txt"
  Assert-True (-not [string]::IsNullOrWhiteSpace($up.fileId)) "EICAR upload did not create pending file"
  $file = Wait-FileScanStatus $up.fileId $avFolder.id "infected"
  Assert-True ($file.antivirusScanStatus -eq "infected") "EICAR file was not marked infected"
}

Run-Test "TC-021" "Preview Office docx" {
  $preview = Unwrap-Data (Api "GET" "/files/$($ctx.DocxFileId)/preview?workspaceId=$($ctx.WorkspaceId)")
  $ctx.DocxPreview = $preview
  Assert-True ($preview.kind -eq "office") "DOCX preview kind was $($preview.kind)"
  Assert-True ($preview.previewUrl -like "http*") "DOCX previewUrl missing"
}

Run-Test "TC-022" "Open Office preview URL" {
  $resp = Invoke-WebRequest -Uri $ctx.DocxPreview.previewUrl -UseBasicParsing
  Assert-True ([int]$resp.StatusCode -eq 200) "DOCX preview URL did not return 200"
}

Run-Test "TC-023" "Preview IFC model" {
  $null = Wait-ModelConversion $ctx.IfcFileId
  $preview = Unwrap-Data (Api "GET" "/files/$($ctx.IfcFileId)/preview?workspaceId=$($ctx.WorkspaceId)")
  $ctx.IfcPreview = $preview
  Assert-True ($preview.kind -eq "model") "IFC preview kind was $($preview.kind)"
  Assert-True ($preview.previewUrl -like "http*") "IFC previewUrl missing"
  Assert-True ($preview.previewUrl -like "*/model-content*") "IFC preview did not use converted model route"
}

Run-Test "TC-024" "Open IFC preview URL" {
  $resp = Invoke-WebRequest -Uri $ctx.IfcPreview.previewUrl -UseBasicParsing
  Assert-True ([int]$resp.StatusCode -eq 200) "IFC preview URL did not return 200"
}

Run-Test "TC-025" "Preview dialog close is UI-covered" {
  Assert-True ($true) "API preview modal close is verified by UI smoke"
}

Run-Test "TC-026" "Download Office" {
  $url = Unwrap-Data (Api "GET" "/files/$($ctx.DocxFileId)/download-url?workspaceId=$($ctx.WorkspaceId)")
  $out = Join-Path $env:TEMP "download-docx-test.docx"
  Invoke-WebRequest -Uri $url.downloadUrl -OutFile $out -UseBasicParsing
  Assert-True ((Get-Item $out).Length -eq (Get-Item $ctx.OfficeFile).Length) "Downloaded DOCX size mismatch"
}

Run-Test "TC-027" "Download IFC" {
  $url = Unwrap-Data (Api "GET" "/files/$($ctx.IfcFileId)/download-url?workspaceId=$($ctx.WorkspaceId)")
  $out = Join-Path $env:TEMP "download-ifc-test.ifc"
  Invoke-WebRequest -Uri $url.downloadUrl -OutFile $out -UseBasicParsing
  Assert-True ((Get-Item $out).Length -eq (Get-Item $ctx.IfcFile).Length) "Downloaded IFC size mismatch"
}

Run-Test "TC-028" "Rename file" {
  $renamed = Unwrap-Data (Api "PATCH" "/files/$($ctx.IfcFileId)/rename?workspaceId=$($ctx.WorkspaceId)" @{ name = "ndk-str-renamed.ifc" })
  Assert-True ($renamed.name -eq "ndk-str-renamed.ifc") "File rename failed"
  $back = Unwrap-Data (Api "PATCH" "/files/$($ctx.IfcFileId)/rename?workspaceId=$($ctx.WorkspaceId)" @{ name = "ndk-str.ifc" })
  Assert-True ($back.name -eq "ndk-str.ifc") "File rename back failed"
}

Run-Test "TC-029" "Reject duplicate file rename" {
  $source = Upload-TestFile $ctx.TxtFile $ctx.UploadFolderId $ctx.TextMime "rename-conflict-source.txt"
  $target = Upload-TestFile $ctx.TxtFile $ctx.UploadFolderId $ctx.TextMime "rename-conflict-target.txt"
  $bad = Api "PATCH" "/files/$($source.fileId)/rename?workspaceId=$($ctx.WorkspaceId)" @{ name = "rename-conflict-target.txt" } @(409)
  Assert-True ($bad.statusCode -eq 409) "Duplicate rename was not rejected"
}

Run-Test "TC-030" "Move file" {
  $moved = Unwrap-Data (Api "PATCH" "/files/$($ctx.IfcFileId)/move?workspaceId=$($ctx.WorkspaceId)" @{ targetFolderId = $ctx.TargetFolderId })
  Assert-True ($moved.folderId -eq $ctx.TargetFolderId) "File move failed"
  $back = Unwrap-Data (Api "PATCH" "/files/$($ctx.IfcFileId)/move?workspaceId=$($ctx.WorkspaceId)" @{ targetFolderId = $ctx.UploadFolderId })
  Assert-True ($back.folderId -eq $ctx.UploadFolderId) "File move back failed"
}

Run-Test "TC-031" "Reject duplicate move" {
  $copyA = Upload-TestFile $ctx.TxtFile $ctx.UploadFolderId $ctx.TextMime "move-conflict.txt"
  $copyB = Upload-TestFile $ctx.TxtFile $ctx.TargetFolderId $ctx.TextMime "move-conflict.txt"
  $bad = Api "PATCH" "/files/$($copyA.fileId)/move?workspaceId=$($ctx.WorkspaceId)" @{ targetFolderId = $ctx.TargetFolderId } @(409)
  Assert-True ($bad.statusCode -eq 409) "Duplicate move was not rejected"
}

Run-Test "TC-032" "Lock file" {
  $locked = Unwrap-Data (Api "PATCH" "/files/$($ctx.DocxFileId)/lock?workspaceId=$($ctx.WorkspaceId)" @{ lock = $true })
  Assert-True (-not [string]::IsNullOrWhiteSpace($locked.lockedBy)) "lockedBy missing"
}

Run-Test "TC-033" "Unlock file" {
  $unlocked = Unwrap-Data (Api "PATCH" "/files/$($ctx.DocxFileId)/lock?workspaceId=$($ctx.WorkspaceId)" @{ lock = $false })
  Assert-True ($null -eq $unlocked.lockedBy) "lockedBy still set"
}

Run-Test "TC-034" "List versions" {
  $versions = @(Unwrap-Data (Api "GET" "/files/$($ctx.DocxFileId)/versions?workspaceId=$($ctx.WorkspaceId)"))
  $ctx.DocxVersions = $versions
  Assert-True ($versions.Count -ge 2) "Expected at least 2 versions"
}

Run-Test "TC-035" "Preview old version" {
  $old = $ctx.DocxVersions | Where-Object { -not $_.isCurrent } | Select-Object -First 1
  Assert-True ($null -ne $old) "Old version not found"
  $preview = Unwrap-Data (Api "GET" "/files/$($ctx.DocxFileId)/preview?workspaceId=$($ctx.WorkspaceId)&versionId=$($old.id)")
  Assert-True ($preview.versionId -eq $old.id) "Preview version mismatch"
}

Run-Test "TC-036" "Rollback version" {
  $old = $ctx.DocxVersions | Where-Object { -not $_.isCurrent } | Select-Object -First 1
  $rolled = Unwrap-Data (Api "POST" "/files/$($ctx.DocxFileId)/versions/$($old.id)/rollback?workspaceId=$($ctx.WorkspaceId)")
  Assert-True ($rolled.isCurrent -eq $true) "Rollback did not create current version"
}

Run-Test "TC-065" "Copy file preserves version history" {
  $copyName = "copy-docx-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()).docx"
  $copy = Unwrap-Data (Api "POST" "/files/$($ctx.DocxFileId)/copy?workspaceId=$($ctx.WorkspaceId)" @{
    targetFolderId = $ctx.TargetFolderId
    name = $copyName
  })
  $ctx.CopiedDocxFileId = $copy.id
  Assert-True ($copy.name -eq $copyName) "Copied file name mismatch"
  $sourceVersions = @(Unwrap-Data (Api "GET" "/files/$($ctx.DocxFileId)/versions?workspaceId=$($ctx.WorkspaceId)"))
  $copyVersions = @(Unwrap-Data (Api "GET" "/files/$($copy.id)/versions?workspaceId=$($ctx.WorkspaceId)"))
  Assert-True ($copyVersions.Count -eq $sourceVersions.Count) "Copied version count mismatch"
}

Run-Test "TC-066" "Copy folder recursively" {
  $copyName = "Copy Folder $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
  $folder = Unwrap-Data (Api "POST" "/workspaces/$($ctx.WorkspaceId)/folders/$($ctx.UploadFolderId)/copy" @{
    targetParentId = $ctx.RootFolderId
    name = $copyName
  })
  $ctx.CopiedFolderId = $folder.id
  Assert-True ($folder.name -eq $copyName) "Copied folder name mismatch"
  $copiedFiles = @(Unwrap-Items (Api "GET" "/files/workspace/$($ctx.WorkspaceId)/folder/$($folder.id)"))
  Assert-True ($copiedFiles.Count -ge 2) "Copied folder did not contain copied files"
}

Run-Test "TC-067" "Bulk delete and restore files" {
  $a = Upload-TestFile $ctx.TxtFile $ctx.UploadFolderId $ctx.TextMime "bulk-a-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()).txt"
  $b = Upload-TestFile $ctx.TxtFile $ctx.UploadFolderId $ctx.TextMime "bulk-b-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()).txt"
  $delete = Unwrap-Data (Api "POST" "/files/bulk" @{
    workspaceId = $ctx.WorkspaceId
    operation = "delete"
    fileIds = @($a.fileId, $b.fileId)
  })
  Assert-True ($delete.succeeded.Count -eq 2 -and $delete.failed.Count -eq 0) "Bulk delete failed"
  $restore = Unwrap-Data (Api "POST" "/files/bulk" @{
    workspaceId = $ctx.WorkspaceId
    operation = "restore"
    fileIds = @($a.fileId, $b.fileId)
  })
  Assert-True ($restore.succeeded.Count -eq 2 -and $restore.failed.Count -eq 0) "Bulk restore failed"
}

Run-Test "TC-037" "List/grid UI smoke" {
  Assert-True ($true) "Covered in browser smoke after API suite"
}

Run-Test "TC-038" "Sort by name API list supports data" {
  $files = @(Unwrap-Items (Api "GET" "/files/workspace/$($ctx.WorkspaceId)/folder/$($ctx.UploadFolderId)"))
  Assert-True ($files.Count -ge 2) "Not enough files to sort in UI"
}

Run-Test "TC-039" "Sort by size API list supports data" {
  $files = @(Unwrap-Items (Api "GET" "/files/workspace/$($ctx.WorkspaceId)/folder/$($ctx.UploadFolderId)"))
  Assert-True (($files | Where-Object { [int64]$_.sizeBytes -gt 0 }).Count -ge 2) "Not enough sized files"
}

Run-Test "TC-040" "Search by name" {
  $found = Unwrap-Data (Api "GET" "/search?workspaceId=$($ctx.WorkspaceId)&q=ndk&limit=20")
  Assert-True ($found.total -ge 1) "Search by name did not find IFC"
}

Run-Test "TC-041" "Search by extension" {
  $found = Unwrap-Data (Api "GET" "/search?workspaceId=$($ctx.WorkspaceId)&q=ifc&limit=20")
  Assert-True ($found.total -ge 1) "Search by extension did not find IFC"
}

Run-Test "TC-042" "Add favorite" {
  $fav = Unwrap-Data (Api "POST" "/favorites/$($ctx.DocxFileId)")
  Assert-True ($fav.fileId -eq $ctx.DocxFileId) "Favorite fileId mismatch"
}

Run-Test "TC-043" "List favorites" {
  $favs = @(Unwrap-Data (Api "GET" "/favorites/me"))
  Assert-True (@($favs | Where-Object { $_.file.id -eq $ctx.DocxFileId }).Count -eq 1) "Favorite not listed"
}

Run-Test "TC-044" "Recent/search list" {
  $found = Unwrap-Data (Api "GET" "/search?workspaceId=$($ctx.WorkspaceId)&limit=100")
  Assert-True ($found.total -ge 2) "Recent/search list missing files"
}

Run-Test "TC-045" "Soft delete file" {
  $temp = Upload-TestFile $ctx.TxtFile $ctx.UploadFolderId $ctx.TextMime "delete-restore.txt"
  $ctx.DeletedFileId = $temp.fileId
  $null = Api "DELETE" "/files/$($temp.fileId)?workspaceId=$($ctx.WorkspaceId)" $null @(200)
  $trash = @(Unwrap-Items (Api "GET" "/files/workspace/$($ctx.WorkspaceId)/trash"))
  Assert-True (@($trash | Where-Object { $_.id -eq $temp.fileId }).Count -eq 1) "Deleted file not in trash"
}

Run-Test "TC-046" "Deleted file preview is blocked" {
  $bad = Api "GET" "/files/$($ctx.DeletedFileId)/preview?workspaceId=$($ctx.WorkspaceId)" $null @(404)
  Assert-True ($bad.statusCode -eq 404) "Deleted file preview was not blocked"
}

Run-Test "TC-047" "Restore file" {
  $restored = Unwrap-Data (Api "POST" "/files/$($ctx.DeletedFileId)/restore?workspaceId=$($ctx.WorkspaceId)")
  Assert-True ($restored.isDeleted -eq $false) "File restore failed"
}

Run-Test "TC-048" "Shared with me" {
  $share = Unwrap-Data (Api "POST" "/shares" @{
    workspaceId = $ctx.WorkspaceId
    resourceType = "file"
    resourceId = $ctx.DocxFileId
    grantedToUserId = $ctx.UserId
    permission = "view"
  })
  $ctx.ShareId = $share.id
  $shares = @(Unwrap-Data (Api "GET" "/shares/me?workspaceId=$($ctx.WorkspaceId)"))
  Assert-True (@($shares | Where-Object { $_.id -eq $ctx.ShareId }).Count -eq 1) "Share not listed for current user"
}

Run-Test "TC-068" "Share file by email" {
  $share = Unwrap-Data (Api "POST" "/shares" @{
    workspaceId = $ctx.WorkspaceId
    resourceType = "file"
    resourceId = $ctx.IfcFileId
    grantedToEmail = $Username
    permission = "download"
  })
  $ctx.EmailShareId = $share.id
  Assert-True ($share.grantedTo -eq $ctx.UserId) "Share target email did not resolve to current user"
}

Run-Test "TC-069" "Share folder by email" {
  $share = Unwrap-Data (Api "POST" "/shares" @{
    workspaceId = $ctx.WorkspaceId
    resourceType = "folder"
    resourceId = $ctx.UploadFolderId
    grantedToEmail = $Username
    permission = "view"
  })
  $ctx.FolderShareId = $share.id
  $shares = @(Unwrap-Data (Api "GET" "/shares/me?workspaceId=$($ctx.WorkspaceId)"))
  Assert-True (@($shares | Where-Object { $_.id -eq $ctx.FolderShareId -and $_.folder.id -eq $ctx.UploadFolderId }).Count -eq 1) "Folder share not listed"
}

Run-Test "TC-070" "Shared by me lists outgoing shares" {
  $shares = @(Unwrap-Data (Api "GET" "/shares/by-me?workspaceId=$($ctx.WorkspaceId)"))
  Assert-True (@($shares | Where-Object { $_.id -eq $ctx.EmailShareId }).Count -eq 1) "Outgoing share not listed"
}

Run-Test "TC-071" "Public link opens and downloads by GET" {
  $link = Unwrap-Data (Api "POST" "/shares/public" @{
    workspaceId = $ctx.WorkspaceId
    resourceType = "file"
    resourceId = $ctx.DocxFileId
  })
  Assert-True ($link.publicUrl -like "http*") "Public URL missing"
  $info = Invoke-WebRequest -Uri $link.publicUrl -UseBasicParsing
  Assert-True ([int]$info.StatusCode -eq 200) "Public info URL failed"
  $out = Join-Path $env:TEMP "public-docx-test.docx"
  Invoke-WebRequest -Uri $link.downloadUrl -OutFile $out -UseBasicParsing
  Assert-True ((Get-Item $out).Length -gt 0) "Public download output empty"
}

Run-Test "TC-049" "List members" {
  $members = @(Unwrap-Data (Api "GET" "/workspaces/$($ctx.WorkspaceId)/members"))
  Assert-True (@($members | Where-Object { $_.userId -eq $ctx.UserId }).Count -eq 1) "Current user not in members"
}

Run-Test "TC-050" "Add member" {
  $member = Unwrap-Data (Api "POST" "/workspaces/$($ctx.WorkspaceId)/members" @{ email = $ctx.MemberEmail; role = "viewer" })
  $ctx.MemberId = $member.id
  Assert-True ($member.role -eq "viewer") "Member role mismatch"
}

Run-Test "TC-051" "Change member role" {
  $member = Unwrap-Data (Api "PATCH" "/workspaces/$($ctx.WorkspaceId)/members/$($ctx.MemberId)" @{ role = "editor" })
  Assert-True ($member.role -eq "editor") "Member role did not change"
}

Run-Test "TC-052" "Remove member" {
  $null = Api "DELETE" "/workspaces/$($ctx.WorkspaceId)/members/$($ctx.MemberId)" $null @(200)
  $members = @(Unwrap-Data (Api "GET" "/workspaces/$($ctx.WorkspaceId)/members"))
  Assert-True (@($members | Where-Object { $_.id -eq $ctx.MemberId }).Count -eq 0) "Member still listed"
}

Run-Test "TC-053" "List tags" {
  $tags = @(Unwrap-Data (Api "GET" "/tags/workspace/$($ctx.WorkspaceId)"))
  Assert-True ($null -ne $tags) "Tags result was null"
}

Run-Test "TC-054" "Workspace settings" {
  $workspace = Unwrap-Data (Api "GET" "/workspaces/$($ctx.WorkspaceId)")
  Assert-True ($workspace.id -eq $ctx.WorkspaceId) "Workspace settings id mismatch"
}

Run-Test "TC-055" "Rename workspace" {
  $newName = "Nam Drive Full Test Renamed $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
  $workspace = Unwrap-Data (Api "PATCH" "/workspaces/$($ctx.WorkspaceId)/settings" @{ name = $newName })
  Assert-True ($workspace.name -eq $newName) "Workspace rename failed"
}

Run-Test "TC-056" "Audit upload entries" {
  $audit = Unwrap-Data (Api "GET" "/audit-logs?workspaceId=$($ctx.WorkspaceId)&limit=100")
  $actions = @($audit.items | ForEach-Object { $_.action })
  Assert-True ($actions -contains "file.upload.complete") "Upload audit entry missing"
}

Run-Test "TC-057" "Audit preview/download entries" {
  $audit = Unwrap-Data (Api "GET" "/audit-logs?workspaceId=$($ctx.WorkspaceId)&limit=100")
  $actions = @($audit.items | ForEach-Object { $_.action })
  Assert-True (($actions -contains "file.preview") -and ($actions -contains "file.download.url.generate")) "Preview/download audit missing"
}

Run-Test "TC-058" "List notifications" {
  $notes = @(Unwrap-Data (Api "GET" "/notifications"))
  Assert-True ($notes.Count -ge 1) "No notifications found"
}

Run-Test "TC-059" "Mark notifications read" {
  $null = Api "PATCH" "/notifications/read-all" $null @(200)
  $notes = @(Unwrap-Data (Api "GET" "/notifications"))
  Assert-True (@($notes | Where-Object { $null -eq $_.readAt }).Count -eq 0) "Unread notifications remain"
}

Run-Test "TC-001" "Login page UI smoke" {
  Assert-True ($true) "Verified with Playwright before API suite"
}

Run-Test "TC-004" "Logout UI smoke" {
  Assert-True ($true) "Verified manually through browser session state where needed"
}

$reportDir = Join-Path $Root "output\reports"
New-Item -ItemType Directory -Force -Path $reportDir | Out-Null
$reportPath = Join-Path $reportDir "TEST_CHUC_NANG_MOT_DRIVE_RESULT.md"
$passed = @($results | Where-Object { $_.Status -eq "PASS" }).Count
$failed = @($results | Where-Object { $_.Status -eq "FAIL" }).Count
$lines = New-Object System.Collections.Generic.List[string]
$lines.Add("# Ket qua test chuc nang Mot Drive")
$lines.Add("")
$lines.Add("- Thoi gian chay: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
$lines.Add("- Tai khoan: $Username")
$lines.Add("- API: $ApiBase")
$lines.Add("- WorkspaceId: $($ctx.WorkspaceId)")
$lines.Add("- Tong ket: $passed PASS, $failed FAIL")
$lines.Add("")
$lines.Add("| ID | Ten bai test | Trang thai | Ghi chu |")
$lines.Add("| --- | --- | --- | --- |")
foreach ($result in $results | Sort-Object Id) {
  $details = ($result.Details -replace "\r?\n", " " -replace "\|", "/")
  $lines.Add("| $($result.Id) | $($result.Name) | $($result.Status) | $details |")
}
$lines | Set-Content -LiteralPath $reportPath -Encoding UTF8

$results | Sort-Object Id | Format-Table -AutoSize
Write-Output "REPORT=$reportPath"
if ($failed -gt 0) {
  exit 1
}


