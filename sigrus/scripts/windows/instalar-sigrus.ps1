# Instalação guiada do SIGRUS num PC Windows. NÃO TESTADO em Windows: leia as mensagens e confira cada etapa.
# Uso (PowerShell, dentro da pasta do projeto):  Set-ExecutionPolicy -Scope Process Bypass; .\scripts\windows\instalar-sigrus.ps1
# Pré-requisitos: Node.js 22, PostgreSQL 16 (senha do usuário "postgres" em mãos) e Tailscale já instalados.
# O script NÃO grava senhas em arquivo além do backend\.env (que fica só neste PC).
$ErrorActionPreference = 'Stop'
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
function Passo($t) { Write-Host "`n== $t" -ForegroundColor Yellow }
function Senha-Texto($s) { [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)) }
function Aleatorio($n) { -join ((48..57) + (65..90) + (97..122) | Get-Random -Count $n | ForEach-Object { [char]$_ }) }

Passo '1/6 Conferindo programas'
foreach ($c in 'node', 'npm') { if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { throw "Não achei '$c'. Instale o Node.js 22 LTS e abra um PowerShell novo." } }
$nv = (node -v); Write-Host "Node $nv"
if ([int]($nv.TrimStart('v').Split('.')[0]) -lt 22) { throw 'Precisa do Node 22 ou mais novo.' }
$psql = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\psql.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
if (-not $psql) { throw 'Não achei o psql do PostgreSQL em C:\Program Files\PostgreSQL. Instale o PostgreSQL 16.' }
Write-Host "psql: $($psql.FullName)"

Passo '2/6 Criando o banco do SIGRUS'
$pgAdmin = Senha-Texto (Read-Host 'Senha do usuário "postgres" do PostgreSQL' -AsSecureString)
$dbSenha = Aleatorio 32   # senha aleatória do usuário "sigrus" (só letras e números: segura dentro da URL)
$env:PGPASSWORD = $pgAdmin
try {
  $existe = & $psql.FullName -h 127.0.0.1 -U postgres -tAc "SELECT 1 FROM pg_roles WHERE rolname='sigrus'"
  if ($LASTEXITCODE -ne 0) { throw 'Não consegui entrar no PostgreSQL. Confira a senha e se o serviço está rodando.' }
  if ($existe -eq '1') {
    Write-Host 'O usuário "sigrus" já existe: atualizando a senha.'
    & $psql.FullName -h 127.0.0.1 -U postgres -c "ALTER ROLE sigrus LOGIN PASSWORD '$dbSenha'" | Out-Null
  } else {
    & $psql.FullName -h 127.0.0.1 -U postgres -c "CREATE ROLE sigrus LOGIN PASSWORD '$dbSenha'" | Out-Null
  }
  $db = & $psql.FullName -h 127.0.0.1 -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='sigrus'"
  if ($db -ne '1') { & $psql.FullName -h 127.0.0.1 -U postgres -c 'CREATE DATABASE sigrus OWNER sigrus' | Out-Null }
} finally { Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue; $pgAdmin = $null }
Write-Host 'Banco "sigrus" pronto.'

Passo '3/6 Dados do administrador'
$email = Read-Host 'E-mail do administrador (ex.: nome@rondonopolis.mt.gov.br)'
$a1 = Senha-Texto (Read-Host 'Senha inicial do administrador (mín. 12 caracteres; será trocada no 1º acesso)' -AsSecureString)
if ($a1.Length -lt 12) { throw 'Senha curta demais.' }

Passo '4/6 Gerando chaves e escrevendo backend\.env'
$envPath = Join-Path $raiz 'backend\.env'
if (Test-Path $envPath) {
  $bak = "$envPath.antigo-$(Get-Date -Format yyyyMMdd-HHmmss)"; Copy-Item $envPath $bak
  Write-Host "Já existia um .env: copiei para $bak. ATENÇÃO: trocar a DATA_ENCRYPTION_KEY impede ler a credencial do GMUS salva."
}
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
function Hex($n) { $b = New-Object byte[] $n; $rng.GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') }) }
$linhas = @(
  'NODE_ENV=production', 'SIGRUS_DEMO=0', 'PORT=4000', 'HOST=127.0.0.1', 'TRUST_PROXY=1', 'SESSION_MINUTES=20',
  "JWT_SECRET=$(Hex 48)", "DATA_ENCRYPTION_KEY=$(Hex 32)",
  "DATABASE_URL=postgres://sigrus:$dbSenha@127.0.0.1:5432/sigrus",
  "INITIAL_ADMIN_EMAIL=$email", "INITIAL_ADMIN_PASSWORD=$a1"
)
[IO.File]::WriteAllLines($envPath, $linhas, (New-Object Text.UTF8Encoding($false)))
$a1 = $null; $dbSenha = $null
& icacls $envPath /inheritance:r /grant:r "$($env:USERNAME):(F)" "SYSTEM:(F)" "Administrators:(F)" | Out-Null
Write-Host "Criado $envPath (acesso restrito). FAÇA UMA CÓPIA DESTE ARQUIVO em local seguro, fora deste PC."

Passo '5/6 Instalando dependências e montando o sistema (pode demorar)'
Push-Location (Join-Path $raiz 'frontend'); npm install; npm run build; Pop-Location
Push-Location (Join-Path $raiz 'backend'); npm install; Pop-Location

Passo '6/6 Pronto'
Write-Host @"
Próximos passos:
  1. Testar:   cd backend; npm start     (abra http://localhost:4000, entre com o e-mail/senha acima e troque a senha)
  2. VPN:      tailscale serve --bg 4000   (NUNCA use 'tailscale funnel')
  3. Automatizar (PowerShell como administrador): cd scripts\windows; .\instalar-tarefas.ps1
  4. Remova o INITIAL_ADMIN_PASSWORD do backend\.env depois do primeiro acesso.
"@
