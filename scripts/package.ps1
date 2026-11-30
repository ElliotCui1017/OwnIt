param([string]$Revision = "HEAD", [Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference = "Stop"
$repo = Split-Path $PSScriptRoot
$commit = git -C $repo rev-parse --verify --end-of-options "$Revision^{commit}"
if ($LASTEXITCODE -ne 0) { throw "Select a local commit." }
$destinationPath = [IO.Path]::GetFullPath($Destination)
if (Test-Path -LiteralPath $destinationPath) { throw "Choose a new ZIP filename." }
$paths = @('.gitignore','.env.example','README.md','CONTRIBUTING.md','package.json','package-lock.json',
  'src','public','study','tests','scripts','experiments')
$reviewerDocs = @('docs/ZIP-TUTOR.md','docs/SCREENING.md','docs/zip-review.html','docs/DEMO.md','docs/SHOWCASE.md','docs/PRODUCT-ACCEPTANCE.md',
  'docs/EXTERNAL-TRIAL.md','docs/FEEDBACK.txt','docs/FEEDBACK.zh-CN.txt','docs/PROJECT-UPDATE.md',
  'docs/BILINGUAL-VALIDATION.md','docs/LANGUAGES.md','docs/V19-RELEASE.md','docs/V191-RELEASE.md','docs/PROJECT-PATHS.md','docs/PROJECT-IMPORT.md','docs/RESPONSIBILITY-PATHS.md','docs/DECISION-LOCATION.md','docs/WORKSPACE-QUALITY.md','docs/try/index.html')
$docs = @(git -C $repo ls-tree --name-only -r $commit -- 'docs' |
  Where-Object { $_ -in $reviewerDocs -or $_ -match '^docs/[^/]+\.json$' })
$paths += @(git -C $repo ls-tree --name-only $commit -- 'demo' 'README.zh-CN.md')
$temp = Join-Path ([IO.Path]::GetDirectoryName($destinationPath)) ("ownit-"+[guid]::NewGuid()+".zip")
try {
  git -C $repo archive --format=zip "--output=$temp" $commit -- @paths @docs
  if ($LASTEXITCODE -ne 0) { throw "Git archive failed." }
  [IO.File]::Move($temp,$destinationPath)
  Write-Output $destinationPath
} finally {
  if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
}
