param(
  [string]$Root = $(if ($env:DMS_ROOT) { $env:DMS_ROOT } else { (Resolve-Path (Join-Path $PSScriptRoot "..")).Path }),
  [string]$FixtureRoot = $(if ($env:DMS_FILE_TEST_FIXTURE_ROOT) { $env:DMS_FILE_TEST_FIXTURE_ROOT } else { "" }),
  [string]$ApiBase = "http://localhost:3000",
  [string]$KeycloakBase = "http://localhost:8080",
  [string]$FrontendOrigin = "http://localhost:5180",
  [string]$Username = $(if ($env:TEST_USERNAME) { $env:TEST_USERNAME } else { "smoke@example.test" }),
  [string]$Password = $(if ($env:TEST_PASSWORD) { $env:TEST_PASSWORD } else { "admin" }),
  [string]$ClientSecret = $(if ($env:KEYCLOAK_CLIENT_SECRET) { $env:KEYCLOAK_CLIENT_SECRET } else { throw "KEYCLOAK_CLIENT_SECRET is required for confidential-client test login." }),
  [int]$ScanTimeoutSeconds = 900,
  [int]$ConversionTimeoutSeconds = 900
)

$ErrorActionPreference = "Stop"
$results = New-Object System.Collections.Generic.List[object]
$ctx = @{}

if ([string]::IsNullOrWhiteSpace($FixtureRoot)) {
  $FixtureRoot = Join-Path $Root "file test"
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

function Get-MimeType {
  param([string]$Path)
  $extension = [System.IO.Path]::GetExtension($Path).TrimStart(".").ToLowerInvariant()
  switch ($extension) {
    "doc" { return "application/msword" }
    "docx" { return "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }
    "xls" { return "application/vnd.ms-excel" }
    "xlsx" { return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
    "ppt" { return "application/vnd.ms-powerpoint" }
    "pptx" { return "application/vnd.openxmlformats-officedocument.presentationml.presentation" }
    "pdf" { return "application/pdf" }
    "png" { return "image/png" }
    "jpg" { return "image/jpeg" }
    "jpeg" { return "image/jpeg" }
    "gif" { return "image/gif" }
    "webp" { return "image/webp" }
    "mp4" { return "video/mp4" }
    "webm" { return "video/webm" }
    "mov" { return "video/quicktime" }
    "ifc" { return "application/octet-stream" }
    "dwg" { return "application/octet-stream" }
    default { return "application/octet-stream" }
  }
}

function Expected-PreviewKind {
  param([string]$Path)
  $extension = [System.IO.Path]::GetExtension($Path).TrimStart(".").ToLowerInvariant()
  switch ($extension) {
    "doc" { return "office" }
    "docx" { return "office" }
    "xls" { return "office" }
    "xlsx" { return "office" }
    "ppt" { return "office" }
    "pptx" { return "office" }
    "pdf" { return "pdf" }
    "png" { return "image" }
    "jpg" { return "image" }
    "jpeg" { return "image" }
    "gif" { return "image" }
    "webp" { return "image" }
    "mp4" { return "video" }
    "webm" { return "video" }
    "mov" { return "video" }
    "ifc" { return "model" }
    default { return "unsupported" }
  }
}

function Supports-RangePreview {
  param([string]$PreviewKind)
  return @("pdf", "image", "video", "audio", "text") -contains $PreviewKind
}

function Get-HeaderValue {
  param($Headers, [string]$Name)
  if ($Headers -is [System.Net.WebHeaderCollection]) {
    return $Headers[$Name]
  }

  foreach ($key in $Headers.Keys) {
    if ([string]::Equals([string]$key, $Name, [System.StringComparison]::OrdinalIgnoreCase)) {
      $value = $Headers[$key]
      if ($value -is [array]) {
        return ($value -join ",")
      }
      return [string]$value
    }
  }
  return $null
}

function Upload-TestFile {
  param(
    [string]$Path,
    [string]$WorkspaceId,
    [string]$FolderId,
    [string]$FileName = $null
  )

  $item = Get-Item -LiteralPath $Path
  $name = if ($FileName) { $FileName } else { $item.Name }
  $mimeType = Get-MimeType $item.FullName
  $urlPayload = Unwrap-Data (Api "POST" "/files/upload/url" @{
    workspaceId = $WorkspaceId
    folderId = $FolderId
    fileName = $name
    mimeType = $mimeType
    sizeBytes = [int64]$item.Length
  })

  $curlArgs = @(
    "--fail",
    "--silent",
    "--show-error",
    "--request",
    "PUT",
    "--header",
    "Content-Type: $mimeType",
    "--data-binary",
    "@$($item.FullName)",
    $urlPayload.uploadUrl
  )
  & curl.exe @curlArgs
  if ($LASTEXITCODE -ne 0) {
    throw "Upload stream failed for $($item.Name) with curl exit code $LASTEXITCODE"
  }

  return Unwrap-Data (Api "POST" "/files/upload/complete" @{
    workspaceId = $WorkspaceId
    folderId = $FolderId
    fileName = $name
    objectKey = $urlPayload.objectKey
    mimeType = $mimeType
    sizeBytes = [int64]$item.Length
  })
}

function Upload-Content {
  param(
    [string]$Content,
    [string]$WorkspaceId,
    [string]$FolderId,
    [string]$FileName
  )

  $bytes = [System.Text.Encoding]::UTF8.GetBytes($Content)
  $urlPayload = Unwrap-Data (Api "POST" "/files/upload/url" @{
    workspaceId = $WorkspaceId
    folderId = $FolderId
    fileName = $FileName
    mimeType = "text/plain"
    sizeBytes = [int64]$bytes.Length
  })
  Invoke-WebRequest -Method Put -Uri $urlPayload.uploadUrl -Headers (Get-UploadHeaders $urlPayload) -Body $bytes -ContentType "text/plain" -UseBasicParsing | Out-Null
  return Unwrap-Data (Api "POST" "/files/upload/complete" @{
    workspaceId = $WorkspaceId
    folderId = $FolderId
    fileName = $FileName
    objectKey = $urlPayload.objectKey
    mimeType = "text/plain"
    sizeBytes = [int64]$bytes.Length
  })
}

function Wait-FileScanStatus {
  param(
    [string]$WorkspaceId,
    [string]$FolderId,
    [string]$FileId,
    [string]$ExpectedStatus = "clean",
    [int]$TimeoutSeconds = $ScanTimeoutSeconds
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  do {
    $files = @(Unwrap-Items (Api "GET" "/files/workspace/$WorkspaceId/folder/$FolderId"))
    $file = $files | Where-Object { $_.id -eq $FileId } | Select-Object -First 1
    if ($file -and $file.antivirusScanStatus -eq $ExpectedStatus) {
      return $file
    }
    if ($file -and @("infected", "error", "timeout") -contains $file.antivirusScanStatus) {
      throw "File $FileId scan ended as $($file.antivirusScanStatus): $($file.antivirusScanResult)"
    }
    $jobs = @(Unwrap-Data (Api "GET" "/workspaces/$WorkspaceId/jobs?fileId=$FileId"))
    $failed = $jobs | Where-Object { $_.type -eq "antivirus_scan" -and $_.status -eq "failed" } | Select-Object -First 1
    if ($failed) {
      throw "Antivirus job failed: $($failed.error)"
    }
    Start-Sleep -Seconds 2
  } while ((Get-Date) -lt $deadline)

  throw "Timed out waiting for $FileId scan status $ExpectedStatus"
}

function Wait-PreviewReady {
  param(
    [string]$WorkspaceId,
    [string]$FileId,
    [string]$VersionId,
    [string]$ExpectedKind,
    [int]$TimeoutSeconds = $ConversionTimeoutSeconds
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  do {
    $preview = Unwrap-Data (Api "GET" "/files/$FileId/preview?workspaceId=$WorkspaceId&versionId=$VersionId")
    if ($ExpectedKind -ne "model") {
      return $preview
    }
    $conversion = $preview.processing.modelConversion
    if ($conversion.status -eq "ready") {
      return $preview
    }
    if ($conversion.status -eq "failed") {
      throw "Model conversion failed: $($conversion.error)"
    }
    Start-Sleep -Seconds 5
  } while ((Get-Date) -lt $deadline)

  throw "Timed out waiting for model preview readiness"
}

function Assert-CorpHeader {
  param($Response, [string]$Name)
  $corp = Get-HeaderValue $Response.Headers "Cross-Origin-Resource-Policy"
  Assert-True ($corp -eq "cross-origin") "$Name missing Cross-Origin-Resource-Policy: cross-origin"
}

function Assert-ExposedMediaHeaders {
  param($Response, [string]$Name)
  $exposed = Get-HeaderValue $Response.Headers "Access-Control-Expose-Headers"
  foreach ($headerName in @("Accept-Ranges", "Content-Range", "Content-Length", "Content-Type", "Content-Disposition")) {
    Assert-True ($exposed -like "*$headerName*") "$Name does not expose $headerName"
  }
}

function Test-OpenUrl {
  param([string]$Url, [string]$Name)
  $resp = Invoke-WebRequest -Method Get -Uri $Url -Headers @{ Origin = $FrontendOrigin } -UseBasicParsing
  Assert-True ([int]$resp.StatusCode -eq 200) "$Name open URL returned HTTP $($resp.StatusCode)"
  Assert-CorpHeader $resp "$Name open URL"
  Assert-ExposedMediaHeaders $resp "$Name open URL"
  return $resp
}

function Test-RangeUrl {
  param([string]$Url, [string]$Name)
  $request = [System.Net.HttpWebRequest]::Create($Url)
  $request.Method = "GET"
  $request.Headers.Add("Origin", $FrontendOrigin)
  $request.AddRange(0, 1023)
  $response = $request.GetResponse()
  try {
    Assert-True ([int]$response.StatusCode -eq 206) "$Name range URL returned HTTP $([int]$response.StatusCode)"
    Assert-True ((Get-HeaderValue $response.Headers "Accept-Ranges") -eq "bytes") "$Name missing Accept-Ranges header"
    Assert-True ((Get-HeaderValue $response.Headers "Content-Range") -like "bytes 0-*") "$Name missing Content-Range header"
    Assert-CorpHeader $response "$Name range URL"
    Assert-ExposedMediaHeaders $response "$Name range URL"
    return $response
  } finally {
    $response.Close()
  }
}

Run-Test "FT-001" "Health ready" {
  $resp = Invoke-WebRequest -Method Get -Uri "$ApiBase/health/ready" -UseBasicParsing
  $payload = Unwrap-Data (Convert-ResponseContent $resp)
  Assert-True ($payload.status -eq "ready") "Readiness status was not ready"
}

Run-Test "FT-002" "Login" {
  $ctx.Token = Get-Token $Username $Password
  $ctx.TokenExpiresAt = Get-TokenExpiry $ctx.Token
  $me = Unwrap-Data (Api "GET" "/auth/me")
  $ctx.UserId = $me.id
  Assert-True ($me.email -eq $Username) "Authenticated user mismatch"
}

Run-Test "FT-003" "Create My folder and file" {
  $mine = @(Unwrap-Data (Api "GET" "/workspaces/mine"))
  $personal = $mine | Where-Object { $_.workspaceType -eq "personal" -or $_.workspace_type -eq "personal" -or $_.type -eq "personal" } | Select-Object -First 1
  Assert-True ($null -ne $personal) "Personal workspace not found"
  $ctx.PersonalWorkspaceId = $personal.id
  $roots = @(Unwrap-Data (Api "GET" "/workspaces/$($personal.id)/folders"))
  $root = $roots | Where-Object { $null -eq $_.parentId } | Select-Object -First 1
  Assert-True ($null -ne $root) "Personal root folder not found"
  $folder = Unwrap-Data (Api "POST" "/workspaces/$($personal.id)/folders" @{
    name = "My file test smoke $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
    parentId = $root.id
  })
  $upload = Upload-Content "Created through My smoke $(Get-Date -Format o)" $personal.id $folder.id "my-smoke.txt"
  $file = Wait-FileScanStatus $personal.id $folder.id $upload.fileId "clean" 120
  Assert-True ($file.name -eq "my-smoke.txt") "My smoke file was not listed after scan"
}

Run-Test "FT-004" "Create fixture workspace and folder" {
  Assert-True (Test-Path -LiteralPath $FixtureRoot) "Fixture folder not found: $FixtureRoot"
  $workspaceName = "File Test Preview Smoke $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"
  $workspace = Unwrap-Data (Api "POST" "/workspaces" @{
    name = $workspaceName
    type = "project"
    description = "Automated fixture preview smoke for file test folder"
  })
  $ctx.WorkspaceId = $workspace.id
  $roots = @(Unwrap-Data (Api "GET" "/workspaces/$($workspace.id)/folders"))
  $root = $roots | Where-Object { $null -eq $_.parentId } | Select-Object -First 1
  Assert-True ($null -ne $root) "Fixture workspace root folder not found"
  $folder = Unwrap-Data (Api "POST" "/workspaces/$($workspace.id)/folders" @{
    name = "Uploaded fixtures"
    parentId = $root.id
  })
  $ctx.FolderId = $folder.id
  $folderInfo = @(Unwrap-Data (Api "GET" "/workspaces/$($workspace.id)/folders?parentId=$($root.id)")) | Where-Object { $_.id -eq $folder.id } | Select-Object -First 1
  Assert-True ($folderInfo.name -eq "Uploaded fixtures") "Folder information was not returned correctly"
}

$fixtures = @(Get-ChildItem -LiteralPath $FixtureRoot -File | Sort-Object Name)
$fixtureIndex = 0
foreach ($fixture in $fixtures) {
  $fixtureIndex += 1
  $idPrefix = "FT-{0:D3}" -f ($fixtureIndex + 10)
  Run-Test "$idPrefix-upload" "Upload and scan $($fixture.Name)" {
    Assert-True (-not [string]::IsNullOrWhiteSpace($ctx.WorkspaceId)) "Workspace was not created"
    $upload = Upload-TestFile $fixture.FullName $ctx.WorkspaceId $ctx.FolderId
    $file = Wait-FileScanStatus $ctx.WorkspaceId $ctx.FolderId $upload.fileId "clean"
    if (-not $ctx.Uploads) {
      $ctx.Uploads = @()
    }
    $ctx.Uploads += [pscustomobject]@{
      Path = $fixture.FullName
      Name = $fixture.Name
      FileId = $upload.fileId
      VersionId = $upload.versionId
      Kind = Expected-PreviewKind $fixture.FullName
      Size = [int64]$fixture.Length
    }
    Assert-True ($file.name -eq $fixture.Name) "Uploaded file was not listed after scan"
  }
}

Run-Test "FT-100" "Recent/search lists uploaded fixtures" {
  $recent = Unwrap-Data (Api "GET" "/search?workspaceId=$($ctx.WorkspaceId)&limit=200")
  $names = @($recent.items | ForEach-Object { $_.name })
  foreach ($upload in @($ctx.Uploads)) {
    Assert-True ($names -contains $upload.Name) "Recent/search did not include $($upload.Name)"
  }
}

Run-Test "FT-101" "Share view lists shared fixture" {
  $first = @($ctx.Uploads | Where-Object { $_.Kind -ne "unsupported" } | Select-Object -First 1)
  Assert-True ($null -ne $first) "No supported preview fixture available to share"
  $share = Unwrap-Data (Api "POST" "/shares" @{
    workspaceId = $ctx.WorkspaceId
    resourceType = "file"
    resourceId = $first.FileId
    grantedToUserId = $ctx.UserId
    permission = "view"
  })
  $shares = @(Unwrap-Data (Api "GET" "/shares/me?workspaceId=$($ctx.WorkspaceId)"))
  Assert-True (@($shares | Where-Object { $_.id -eq $share.id }).Count -eq 1) "Shared fixture was not listed in shared-with-me"
}

foreach ($upload in @($ctx.Uploads)) {
  Run-Test "FT-preview-$($upload.FileId.Substring(0, 8))" "Preview/open $($upload.Name)" {
    $preview = Wait-PreviewReady $ctx.WorkspaceId $upload.FileId $upload.VersionId $upload.Kind
    Assert-True ($preview.fileName -eq $upload.Name) "Preview fileName mismatch"
    Assert-True ($preview.openUrl -like "http*") "Open URL missing"
    Assert-True ($preview.downloadUrl -like "http*") "Download URL missing"

    if ($upload.Kind -eq "unsupported") {
      Assert-True ($preview.previewStatus -eq "unsupported") "Unsupported fixture did not return unsupported preview status"
      $null = Test-OpenUrl $preview.openUrl "$($upload.Name)"
      return
    }

    Assert-True ($preview.kind -eq $upload.Kind) "Expected preview kind $($upload.Kind), got $($preview.kind)"
    Assert-True ($preview.previewStatus -eq "supported") "Preview status was $($preview.previewStatus)"

    if ($preview.kind -eq "office") {
      $resp = Invoke-WebRequest -Method Get -Uri $preview.previewUrl -Headers @{ Origin = $FrontendOrigin } -MaximumRedirection 0 -UseBasicParsing -ErrorAction SilentlyContinue
      Assert-True (@(200, 302) -contains [int]$resp.StatusCode) "$($upload.Name) office preview route returned HTTP $($resp.StatusCode)"
    } elseif ($preview.kind -eq "model") {
      $resp = Invoke-WebRequest -Method Get -Uri $preview.previewUrl -Headers @{ Origin = $FrontendOrigin } -UseBasicParsing
      Assert-True ([int]$resp.StatusCode -eq 200) "$($upload.Name) model preview returned HTTP $($resp.StatusCode)"
      Assert-CorpHeader $resp "$($upload.Name) model preview"
    } else {
      $null = Test-OpenUrl $preview.previewUrl "$($upload.Name) preview"
    }

    $null = Test-OpenUrl $preview.openUrl "$($upload.Name) open"
    if (Supports-RangePreview $preview.kind) {
      $null = Test-RangeUrl $preview.openUrl "$($upload.Name) open"
    }
  }
}

$reportDir = Join-Path $Root "output\reports"
New-Item -ItemType Directory -Force -Path $reportDir | Out-Null
$reportPath = Join-Path $reportDir "TEST_FILE_TEST_PREVIEW_RESULT.md"
$passed = @($results | Where-Object { $_.Status -eq "PASS" }).Count
$failed = @($results | Where-Object { $_.Status -eq "FAIL" }).Count
$lines = New-Object System.Collections.Generic.List[string]
$lines.Add("# File Test Preview Smoke Result")
$lines.Add("")
$lines.Add("- Run time: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')")
$lines.Add("- Fixture folder: $FixtureRoot")
$lines.Add("- API: $ApiBase")
$lines.Add("- Frontend origin: $FrontendOrigin")
$lines.Add("- WorkspaceId: $($ctx.WorkspaceId)")
$lines.Add("- Summary: $passed PASS, $failed FAIL")
$lines.Add("")
$lines.Add("| ID | Test | Status | Details |")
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



