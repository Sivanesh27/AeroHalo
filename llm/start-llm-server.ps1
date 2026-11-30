# Starts the project LLM (llm/LLM.gguf = Mistral-7B-Instruct v0.2, Q2_K) as an
# OpenAI-compatible server on http://127.0.0.1:8081/v1 using llama.cpp.
# Then start the AeroHalo server with:  $env:LLM_API_URL="http://127.0.0.1:8081/v1"; npm start
param(
  [int]$Port = 8081,
  [int]$Context = 4096,
  [int]$Threads = [Math]::Max(2, [Environment]::ProcessorCount - 2)
)
$ErrorActionPreference = 'Stop'
$model = Join-Path $PSScriptRoot 'LLM.gguf'
if (-not (Test-Path $model)) { Write-Error "Model not found: $model" }

$exe = (Get-Command llama-server -ErrorAction SilentlyContinue).Source
if (-not $exe) {
  Write-Host "llama.cpp (llama-server) is not installed." -ForegroundColor Yellow
  $ans = Read-Host "Install it now with winget (ggml.llamacpp)? [y/N]"
  if ($ans -match '^[yY]') {
    winget install --id ggml.llamacpp -e --accept-source-agreements --accept-package-agreements
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
    $exe = (Get-Command llama-server -ErrorAction SilentlyContinue).Source
  }
  if (-not $exe) { Write-Error "Install llama.cpp from https://github.com/ggml-org/llama.cpp/releases and put llama-server on PATH." }
}

Write-Host "Starting $exe on port $Port with $Threads threads (needs ~4 GB free RAM)..." -ForegroundColor Cyan
Write-Host "In another terminal:  `$env:LLM_API_URL='http://127.0.0.1:$Port/v1'; npm start" -ForegroundColor Green
& $exe -m $model --host 127.0.0.1 --port $Port -c $Context -t $Threads --alias mistral-7b-instruct-v0.2
