param([switch]$StartDocker)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$template = Join-Path $repoRoot 'docker-compose.pc.yml'
$override = Join-Path $repoRoot 'docker-compose.override.yml'
$localContext = 'desktop-linux'

if ($env:OS -ne 'Windows_NT') {
    throw 'Este script e exclusivo do Docker Desktop no PC Windows. Nao execute no servidor.'
}

# Use um contexto explicito: nunca executar contra DOCKER_HOST ou um contexto SSH.
$endpointJson = & docker context inspect $localContext --format '{{json .Endpoints.docker.Host}}' 2>$null
if ($LASTEXITCODE -ne 0 -or -not $endpointJson) {
    throw 'O contexto desktop-linux do Docker Desktop nao esta disponivel.'
}
$endpoint = $endpointJson | ConvertFrom-Json
if ($endpoint -notmatch '^npipe://[./]+pipe/dockerDesktopLinuxEngine$') {
    throw 'Endpoint inesperado: a protecao so pode operar no Docker Desktop local.'
}

if (Test-Path -LiteralPath $override) {
    if ((Get-FileHash -LiteralPath $override).Hash -ne (Get-FileHash -LiteralPath $template).Hash) {
        throw 'Ja existe um override local diferente. Preserve-o e integre docker-compose.pc.yml antes de continuar.'
    }
} else {
    Copy-Item -LiteralPath $template -Destination $override
}
Write-Host 'Protecao local instalada; o Compose padrao nao iniciara o tunel publico.'

if ($StartDocker) {
    # Se houver um conector antigo, ele sera parado assim que o daemon responder.
    $desktopExecutable = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if (-not (Test-Path -LiteralPath $desktopExecutable)) {
        throw 'Docker Desktop nao encontrado.'
    }
    Start-Process -FilePath $desktopExecutable -WindowStyle Hidden
}

# Nao imprimir inspect/config completos: podem conter tokens e senhas.
$ready = $false
$deadline = (Get-Date).AddSeconds(50)
do {
    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $engineType = & docker --context $localContext info --format '{{.OSType}}' 2>$null
    $engineExit = $LASTEXITCODE
    $ErrorActionPreference = $previousPreference
    $ready = $engineExit -eq 0 -and $engineType -eq 'linux'
    if ($ready -or -not $StartDocker) { break }
    Start-Sleep -Seconds 1
} while ((Get-Date) -lt $deadline)

if (-not $ready) {
    throw 'Docker ainda indisponivel. A protecao de novos containers foi instalada, mas os conectores antigos ainda precisam ser verificados. Execute este script novamente com o Docker aberto.'
}

$project = Split-Path -Leaf $repoRoot
$ids = @(& docker --context $localContext ps -aq `
    --filter "label=com.docker.compose.project=$project" `
    --filter 'label=com.docker.compose.service=cloudflared')
if ($LASTEXITCODE -ne 0) { throw 'Falha ao localizar conectores locais.' }

foreach ($containerId in $ids) {
    if ([string]::IsNullOrWhiteSpace($containerId)) { continue }
    & docker --context $localContext update --restart=no $containerId | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao desativar o reinicio do conector local.' }
    & docker --context $localContext stop --time 5 $containerId | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao parar o conector local.' }
    $stateText = & docker --context $localContext inspect $containerId `
        --format '{{.State.Running}}|{{.HostConfig.RestartPolicy.Name}}'
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao verificar o conector local.' }
    if ($stateText -ne 'false|no') {
        throw 'O conector local ainda pode reiniciar. Verifique o Docker Desktop.'
    }
}

Write-Host ('Conectores locais desativados: {0}. Bancos e volumes preservados.' -f $ids.Count)
Write-Host 'Para iniciar o Nimrod local: docker compose up -d --build'
