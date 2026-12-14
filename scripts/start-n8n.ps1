# Inicia o n8n local carregando .env.n8n (se existir) ou padrões seguros do Prospector CRM
$ErrorActionPreference = "Stop"
$rootDir = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $rootDir ".env.n8n"

# Defaults seguros
$env:N8N_BLOCK_ENV_ACCESS_IN_NODE = "false"
$env:GENERIC_TIMEZONE = "America/Sao_Paulo"
$env:TZ = "America/Sao_Paulo"
if (-not $env:PROSPECTOR_API_URL) { $env:PROSPECTOR_API_URL = "https://api-prospector-delta.vercel.app" }
if (-not $env:PROSPECTOR_WEB_URL) { $env:PROSPECTOR_WEB_URL = "https://web-sigma-seven-fczm4c576k.vercel.app" }
if (-not $env:HENRIQUE_WHATSAPP_NUMBER) { $env:HENRIQUE_WHATSAPP_NUMBER = "5513991383222" }
if (-not $env:DAILY_OUTREACH_LIMIT) { $env:DAILY_OUTREACH_LIMIT = "10" }
if (-not $env:EVOLUTION_INSTANCE) { $env:EVOLUTION_INSTANCE = "principal" }

if (Test-Path $envFile) {
  Write-Host "Carregando variaveis de $envFile ..." -ForegroundColor Cyan
  Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
      $parts = $line.Split("=", 2)
      $key = $parts[0].Trim()
      $val = $parts[1].Trim()
      if ($key) {
        [Environment]::SetEnvironmentVariable($key, $val, "Process")
      }
    }
  }
} else {
  Write-Host "Aviso: arquivo .env.n8n nao encontrado. Usando padroes do CRM (configure EVOLUTION_API_URL e EVOLUTION_API_KEY em .env.n8n)." -ForegroundColor Yellow
}

Write-Host "Iniciando n8n em http://localhost:5678 ..." -ForegroundColor Green
npx n8n
