param([ValidateSet('Start','Stop','Status')][string]$Action='Start', [string]$Revision='HEAD')
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot
$state=Join-Path $repo '.local/stable'
$images=Join-Path $repo '.local/releases'
$record=Join-Path $state 'host.json'
$port=4328
$base="http://127.0.0.1:$port"
$null=[IO.Directory]::CreateDirectory($state)
$lock=[IO.File]::Open((Join-Path $state 'release.lock'),'OpenOrCreate','ReadWrite','None')
$drain=$null
try {
  $saved=if(Test-Path -LiteralPath $record){Get-Content -Raw -LiteralPath $record | ConvertFrom-Json}
  $listener=Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  $active=$null
  if($listener){
    if(!$saved -or $listener.Count -gt 1 -or $listener.OwningProcess -ne $saved.pid){throw "Port 4328 belongs to another instance. Inspect it before switching."}
    $active=Get-Process -Id $saved.pid
    if($active.StartTime.ToUniversalTime().Ticks -ne ([datetimeoffset]$saved.started).UtcTicks){throw "Recorded instance identity has changed."}
    $health=Invoke-RestMethod "$base/api/health" -TimeoutSec 4
    if($health.release -ne $saved.commit -or $health.product -ne 'OwnIt'){throw "The running release does not match its manifest."}
  }
  if($Action -eq 'Status'){if($active){$health}else{'Stopped'};return}
  $sha=git -C $repo rev-parse --verify --end-of-options "$Revision^{commit}"
  if($LASTEXITCODE -ne 0){throw "Select a local commit."}
  if($Action -eq 'Start' -and $active -and $sha -eq $saved.commit){$health;return}
  if($Action -eq 'Start'){
    $dir=Join-Path $images $sha
    $null=[IO.Directory]::CreateDirectory($images)
    if(!(Test-Path -LiteralPath $dir)){
      $zip=Join-Path $images "$sha.zip"
      if(!(Test-Path -LiteralPath $zip)){ & (Join-Path $PSScriptRoot 'package.ps1') -Revision $sha -Destination $zip }
      $staging=Join-Path $images ("extract-"+[guid]::NewGuid())
      Expand-Archive -LiteralPath $zip -DestinationPath $staging
      if(!(Test-Path -LiteralPath (Join-Path $staging 'src/server.js'))){throw "Incomplete archive."}
      [IO.Directory]::Move($staging,$dir)
    }
  }
  if($active){
    $drain=Join-Path $state ("drain-"+$active.Id)
    [IO.File]::WriteAllText($drain,'release')
    $health=Invoke-RestMethod "$base/api/health" -TimeoutSec 4
    if(!$health.draining){throw "The active host did not enter release mode."}
    if($health.busy -ne 0){throw "A learning request is in progress."}
    if($Action -eq 'Start'){
      $backup=Join-Path $state ("before-"+$sha.Substring(0,7)+"-"+[guid]::NewGuid()+".sqlite")
      node (Join-Path $PSScriptRoot 'workspace-copy.js') backup (Join-Path $state 'ownit.sqlite') $backup
      if($LASTEXITCODE -ne 0){throw "Could not verify the pre-release backup."}
    }
    $health=Invoke-RestMethod "$base/api/health" -TimeoutSec 4
    if($health.busy -ne 0){throw "A learning request is in progress."}
    $active.Kill();$active.WaitForExit()
  }
  if($Action -eq 'Stop'){return}
  $settings=@{PORT="$port"; OWNIT_DB=(Join-Path $state 'ownit.sqlite'); OWNIT_RELEASE=$sha; OWNIT_CONTROL=$state; OWNIT_LOCAL_ENGINE=(Join-Path $repo '.local/zip-engine')}
  $node=(Get-Command node -CommandType Application | Select-Object -First 1).Source
  $argsList=@(('--env-file-if-exists="{0}"' -f (Join-Path $repo '.env')), 'src/server.js')
  $instance=Start-Process -FilePath $node -ArgumentList $argsList -WorkingDirectory $dir -Environment $settings -WindowStyle Hidden -PassThru
  $identity=[ordered]@{pid=$instance.Id;started=$instance.StartTime.ToUniversalTime().ToString('o');commit=$sha}
  $tmpRecord=Join-Path $state ("host-"+[guid]::NewGuid()+".json")
  $identity | ConvertTo-Json | Set-Content -LiteralPath $tmpRecord -Encoding utf8
  [IO.File]::Move($tmpRecord,$record,$true)
  for($i=0;$i -lt 30;$i++){
    if($instance.HasExited){throw "New release exited. Select the last verified revision to recover."}
    try{$health=Invoke-RestMethod "$base/api/health" -TimeoutSec 2}catch{$health=$null}
    if($health -and $health.release -eq $sha){$health;return}
    Start-Sleep -Milliseconds 200
  }
  throw "New release has not passed its health check."
}finally{
  if($drain -and (Test-Path -LiteralPath $drain)){Remove-Item -LiteralPath $drain}
  $lock.Dispose()
}
