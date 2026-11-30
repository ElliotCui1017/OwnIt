# Installs only the pinned OwnIt inference runtime and public weights. Run explicitly.
$ErrorActionPreference='Stop'
$target=Join-Path (Split-Path $PSScriptRoot) '.local/zip-engine'
$null=[IO.Directory]::CreateDirectory($target)
function Get-CheckedFile([string]$url,[string]$name,[string]$hash) {
  $path=Join-Path $target $name
  if(Test-Path -LiteralPath $path) {
    if((Get-FileHash -LiteralPath $path).Hash -ne $hash){throw "Existing $name did not match the expected checksum."}
    return $path
  }
  $partial=Join-Path $target ([guid]::NewGuid().ToString()+'.download')
  try {
    curl.exe --fail --location --silent --show-error --output $partial $url
    if($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $partial).Hash -ne $hash){throw "Download verification failed for $name."}
    [IO.File]::Move($partial,$path)
  } finally {if(Test-Path -LiteralPath $partial){Remove-Item -LiteralPath $partial}}
  return $path
}
$model=Get-CheckedFile 'https://huggingface.co/Qwen/Qwen3-8B-GGUF/resolve/7c41481f57cb95916b40956ab2f0b139b296d974/Qwen3-8B-Q4_K_M.gguf' 'Qwen3-8B-Q4_K_M.gguf' 'd98cdcbd03e17ce47681435b5150e34c1417f50b5c0019dd560e4882c5745785'
$binary=Get-CheckedFile 'https://github.com/ggml-org/llama.cpp/releases/download/b12858/llama-b12858-bin-win-vulkan-x64.zip' 'llama-b12858-vulkan.zip' '377280d58527a80449248cdacbdd556f4f92e735e3b0de375dc60adf7380f0ed'
$engine=Join-Path $target 'b12858'
if(!(Test-Path -LiteralPath $engine)){
  $stage=Join-Path $target ([guid]::NewGuid().ToString())
  Expand-Archive -LiteralPath $binary -DestinationPath $stage
  if(!(Test-Path -LiteralPath (Join-Path $stage 'llama-completion.exe'))){throw "Incomplete engine package."}
  [IO.Directory]::Move($stage,$engine)
}
Write-Output "Local tutor installed in $target. Restart OwnIt to enable it."
