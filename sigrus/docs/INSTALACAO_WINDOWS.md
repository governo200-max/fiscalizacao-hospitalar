# Instalação em um PC Windows (acesso por Tailscale)

> Os scripts `.bat/.ps1` foram escritos mas **não foram testados em Windows** (o desenvolvimento ocorreu em Linux).
> Teste o passo a passo com calma antes de colocar em uso e ajuste caminhos se necessário.
> A persistência em PostgreSQL e o modo de dados reais foram testados em PostgreSQL 16 (Linux).

> **Atalho:** depois do passo 1, rode `scripts\windows\instalar-sigrus.ps1` (cria o banco, o `.env` com chaves novas, instala e monta tudo). Os passos 2 e 3 abaixo são a versão manual.

## 1. Instalar os programas
1. **Node.js 22 LTS** — https://nodejs.org (instalador padrão, marque “Add to PATH”).
2. **PostgreSQL 16** — https://www.postgresql.org/download/windows/ (instalador EDB). Anote a senha do usuário `postgres`.
3. **Git** (opcional, para atualizar) — ou copie a pasta do projeto por pen drive.
4. **Tailscale** — https://tailscale.com/download (entre com a conta da Prefeitura).

## 2. Criar o banco
Abra o **SQL Shell (psql)** do PostgreSQL e rode (troque a senha):
```sql
CREATE ROLE sigrus LOGIN PASSWORD 'UMA-SENHA-FORTE';
CREATE DATABASE sigrus OWNER sigrus;
```
As tabelas são criadas sozinhas pelo SIGRUS na primeira execução.

## 3. Instalar o SIGRUS
Em um PowerShell, dentro da pasta do projeto (ex.: `C:\sigrus\sigrus`):
```powershell
cd frontend; npm install; npm run build
cd ..\backend; npm install
npm run gen-keys            # copie as duas linhas geradas
copy .env.example .env      # edite o .env no Bloco de Notas
```
No `.env` preencha `JWT_SECRET`, `DATA_ENCRYPTION_KEY` (as linhas do `gen-keys`), a senha em `DATABASE_URL` e
`INITIAL_ADMIN_EMAIL`. **Guarde uma cópia do `.env` em local seguro** (sem a `DATA_ENCRYPTION_KEY`, a credencial do GMUS salva não pode ser lida).

## 4. Primeira execução
```powershell
cd backend; npm start
```
Se não definiu `INITIAL_ADMIN_PASSWORD`, uma senha provisória aparece no console. Abra `http://localhost:4000`, entre como
administrador, crie os usuários (Usuários → Novo) e troque a senha provisória. Para cadastrar as unidades/leitos pela primeira vez:
**Integração GMUS → Importação (CSV/Excel)** marcando “Cadastrar automaticamente unidades que ainda não existem”.

## 5. Acesso pelo Tailscale (HTTPS)
1. No painel do Tailscale (admin): ative **MagicDNS** e **HTTPS Certificates**.
2. No PC (PowerShell como administrador): `tailscale serve --bg 4000`
3. Os usuários, com o Tailscale conectado, abrem o endereço mostrado (`https://nome-do-pc.xxxx.ts.net`).
4. **Não** use `tailscale funnel` (abriria o sistema para a internet).
5. Em *Access controls* (ACLs) do Tailscale, restrinja quem pode acessar esse PC aos usuários/aparelhos autorizados.
Como o SIGRUS escuta só em `127.0.0.1`, nada fora do Tailscale alcança o sistema.

## 6. Iniciar sozinho e backup diário
Em PowerShell **como administrador**:
```powershell
cd scripts\windows
Set-ExecutionPolicy -Scope Process Bypass
.\instalar-tarefas.ps1
```
- Cria a tarefa que inicia o SIGRUS ao ligar o PC (e reinicia se cair) e o backup diário às 02:00.
- Backup: edite `backup-sigrus.bat` (`DESTINO` em **outro disco** ou pasta de rede). Crie o arquivo
  `%APPDATA%\postgresql\pgpass.conf` (do usuário que roda a tarefa; para `SYSTEM`, `C:\Windows\System32\config\systemprofile\AppData\Roaming\postgresql\pgpass.conf`) com a linha:
  `127.0.0.1:5432:sigrus:sigrus:UMA-SENHA-FORTE`
- **Teste a restauração** ao menos uma vez: `pg_restore -h 127.0.0.1 -U sigrus -d sigrus_teste arquivo.dump`.

## 7. Atualizar o sistema
Pare a tarefa, copie/`git pull` a nova versão, rode `npm install` e `npm run build` (frontend) e `npm install` (backend),
inicie a tarefa. Os dados ficam no PostgreSQL e não são afetados.

## 8. Checklist de segurança
- [ ] Rode `npm test` na pasta `backend` após cada atualização (inclui os 25 testes de ataque).
- [ ] No primeiro acesso do administrador, o sistema exige trocar a senha provisória.
- [ ] PC com Windows atualizado, disco criptografado (BitLocker) e conta de administrador protegida.
- [ ] `.env` só legível por administradores; cópia da chave guardada em cofre.
- [ ] Backup em outro disco e restauração testada.
- [ ] ACLs do Tailscale restritas; aparelhos de quem saiu do órgão removidos.
- [ ] Ninguém usa o PC como estação comum (navegação, e-mail).
- [ ] No-break (nobreak) para evitar queda de energia durante gravações.
