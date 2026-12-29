$ErrorActionPreference = "Stop"

$chromeCandidates = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
)
$chrome = $chromeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $chrome) {
  Write-Error "Google Chrome nao foi encontrado neste computador."
  exit 1
}

$printer = (Get-ItemProperty -LiteralPath "HKCU:\Software\Microsoft\Windows NT\CurrentVersion\Windows" -Name Device).Device.Split(",")[0]
if ($printer -ne "MP-5100 TH") {
  Write-Error "A impressora padrao e '$printer'. Defina MP-5100 TH como padrao antes de abrir o caixa sem dialogo."
  exit 1
}

$profile = Join-Path $env:LOCALAPPDATA "CoreFlowPDV\ChromeCaixa"
$arguments = @(
  "--user-data-dir=`"$profile`"",
  "--app=https://coreflow-pdv.pages.dev/",
  "--kiosk-printing",
  "--no-first-run"
)
Start-Process -FilePath $chrome -ArgumentList $arguments
