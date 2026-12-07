# transporteUniversitario

Sistema de organização, comunicação e monitoramento do transporte universitário intermunicipal.
Requisitos completos em `ATIVIDADE SEMANA ACADÊMICA - ELABORAÇÃO DO PROJETO.pdf`.

## Stack

- **Back-end:** Node.js + Express, Sequelize (ORM), JWT + bcrypt para login
- **Banco:** PostgreSQL
- **Front-end:** React (Vite) + React Router + Material UI
- **Arquitetura:** MVC — os *models* e *controllers* ficam no back-end, a *view* é o front React

## Estrutura

```
backend/
  database/
    schema.sql     estrutura completa do banco
    alteracoes/    mudanças para quem já criou o banco antes
  scripts/         utilitários (ex.: criar o primeiro organizador)
  src/
    config/        conexão com o banco
    models/        models do Sequelize (M)
    controllers/   regras de cada recurso (C)
    routes/        mapeamento URL -> controller
    middlewares/   autenticar (login) e permitir (perfil)
    utils/         validação, token JWT
    app.js         configuração do Express
    server.js      sobe a API
frontend/
  src/
    pages/         telas (V)
    components/    componentes reutilizáveis (Layout, menu, campos)
    contexts/      AuthProvider (usuário logado)
    hooks/         useAuth()
    routes/        rotas do React Router e proteção por login/perfil
    services/      api.js — chamadas à API (já envia o token)
    utils/         regras de formulário
    theme.js       tema do Material UI (cores, fontes)
```

## Como rodar

1. Banco: ter o PostgreSQL instalado localmente e criar o banco:
   ```sql
   CREATE DATABASE transporte_universitario;
   ```
   Em seguida, conectado em `transporte_universitario`, rodar o
   `backend/database/schema.sql` para criar as tabelas.
   Se você já tinha criado as tabelas antes, rode só os arquivos de
   `backend/database/alteracoes/` que ainda não rodou.
2. Back-end (porta 3333):
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npm run dev
   ```
   No `.env`, ajuste usuário/senha do Postgres e coloque um valor
   aleatório em `JWT_SECRET`.
3. Front-end (porta 5173):
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. Criar o primeiro organizador (pela tela só dá para criar alunos):
   ```bash
   cd backend
   npm run criar-organizador -- "Seu Nome" seu@email.com suasenha
   ```
   Depois de logado, um organizador cadastra outros em **Novo organizador**.

Teste: `http://localhost:3333/api/health` deve responder `{"status":"ok","database":"conectado"}`.

## Autenticação — como usar nas outras partes

**API**

| Método | Rota | Quem acessa |
|---|---|---|
| POST | `/api/auth/cadastro` | público (cria **aluno**) |
| POST | `/api/auth/login` | público |
| GET | `/api/auth/eu` | logado |
| POST | `/api/usuarios/organizadores` | organizador |

Login e cadastro devolvem `{ usuario, token }`. As rotas protegidas exigem o
header `Authorization: Bearer <token>`.

**Protegendo uma rota nova no back-end** (`backend/src/routes/index.js`):

```js
routes.get('/passageiros', autenticar, permitir('organizador'), PassageiroController.listar);
routes.post('/checkins', autenticar, permitir('aluno'), CheckinController.criar);
```

`autenticar` responde 401 sem login; `permitir` responde 403 com perfil errado.
Dentro do controller, `req.usuario` tem `{ id, perfil }` de quem está logado.

**No front-end**

- Chamadas à API: `api('/checkins', { method: 'POST', body: dados })` de
  `services/api.js` — o token vai automaticamente.
- Usuário logado: `const { usuario, sair } = useAuth()`.
- Tela nova: crie em `pages/`, adicione a `<Route>` dentro do bloco do Layout em
  `routes/AppRoutes.jsx` (use `<RotaPrivada perfis={['organizador']}>` para
  restringir por perfil) e o item do menu em `components/menu.js`.

## Pessoa D — mapa, previsão e dashboard

A página inicial `/` agora reúne a viagem do dia, sinal do GPS, mapa, previsão até
um ponto de embarque, situação do check-in e avisos. Usa o layout e o tema Material
UI existentes. O mapa usa **Leaflet 1.9.4 e OpenStreetMap**, sem chave de API.
Somente o Leaflet foi acrescentado às dependências de execução. Playwright é uma
dependência de desenvolvimento, usada pelos testes do navegador.

### Análise e integração

A implementação começou sobre `10c6840`. O rebase de `main` para `origin/main`
trouxe os commits `c8c3f10` e `545fb7e` com as rotas, as viagens e o check-in por
QR da Pessoa B. Como as mudanças da Pessoa D estavam sem commit, a branch
avançou até `545fb7e` e as alterações foram reaplicadas a partir de um stash.
A branch de recuperação é `backup/pessoa-d-antes-rebase-2026-11-30` e o stash
original permanece disponível em `012156294a3deb4212cc0d0d654c5beb581266fa`.

| Conflito ao restaurar a Pessoa D | Resolução |
|---|---|
| `backend/src/routes/index.js` | Registradas as rotas de cadastro, viagem e check-in da B e as de dashboard e GPS da D |
| `frontend/package.json` | Mantidos os pacotes de QR da B, Leaflet e o comando e dependência de testes da D |
| `frontend/package-lock.json` | Regenerado com npm a partir do lockfile de `origin/main` e do manifesto combinado |

O PDF oficial, incluindo o diagrama, define RF03, RF04, RF05 e o caso 4.
O projeto usa Express 5/CommonJS, Sequelize 6/PostgreSQL e React 19/Vite/Material UI.
No backend, nomes JS usam camelCase e colunas SQL usam snake_case; o painel da
Pessoa C já usa consultas SQL parametrizadas via Sequelize. A Pessoa D segue esse
padrão em `models/Monitoramento.js`, com controllers separados.

| Frente | Situação encontrada | Integração da Pessoa D |
|---|---|---|
| A | Login, cadastro, bcrypt, JWT, perfis, layout, cliente HTTP e guards prontos | Reutiliza `autenticar`, `permitir`, `useAuth`, `api` e a rota inicial protegida |
| B | Cadastro de rotas e pontos, início de viagens, QR, vínculo de passageiros e gravação/alteração de check-in | O dashboard lê esses registros e usa o ponto escolhido no check-in como destino inicial da previsão |
| C | Passageiros, busca, envio/listagem de avisos e seed prontos | Reutiliza `GET /avisos`; acrescenta somente o filtro de avisos gerais e corrige a data da viagem no seed |
| D | Tabela `localizacoes` pronta e Home provisória | Implementa GPS, simulador, cálculo, mapa e dashboard |

O GPS usa o schema existente. `localizacoes.viagem_id` já aponta para
`viagens.id`, e cada viagem identifica uma rota e uma data. O índice
`idx_localizacoes_viagem_data` já atende à consulta da última posição. As consultas
de dashboard/mapa não escrevem no banco.

O cadastro da B passou a aceitar latitude e longitude opcionais em pares. A
API continua aceitando pontos no formato anterior (apenas o nome). Iniciar a
viagem agora muda o status para `em_andamento`, inclusive para uma viagem já
agendada, e reaproveita o QR existente. O organizador vê e inicia viagens de
suas rotas ativas. O check-in usa a mesma data de São Paulo e o mesmo prazo
exibido no dashboard. Essas mudanças permitem demonstrar uma rota criada no
aplicativo, da confirmação do aluno até o acompanhamento do ônibus.

O PDF prevalece em duas diferenças de redação: **RF10 é visualizar avisos e RF11
é enviar avisos**, embora os comentários antigos do projeto estejam invertidos;
o caso 4 pede **“Localização indisponível no momento”**, mensagem usada na tela.
Notificações automáticas e histórico aparecem na visão geral do PDF, mas não são
requisitos atribuídos à Pessoa D; não foram acrescentados ao escopo.

### Endpoints e permissões

Todos os endpoints abaixo exigem `Authorization: Bearer <token>`.

| Método | URL a partir de `/api` | Resultado e acesso |
|---|---|---|
| GET | `/dashboard/rotas` | Rotas ativas vinculadas ao aluno ou pertencentes ao organizador |
| GET | `/dashboard?rotaId=1` | Rota, viagem de hoje, pontos, check-in do próprio aluno e monitoramento com previsões |
| POST | `/viagens/1/localizacao` | Recebe GPS; somente o organizador proprietário da rota |
| GET | `/viagens/1/localizacao` | Última posição atual, disponibilidade e horários; aluno vinculado ou organizador proprietário |
| GET | `/avisos?rotaId=ID` | Avisos gerais e da rota ativa, para aluno vinculado ou organizador proprietário |
| GET | `/avisos?gerais=true` | Novo filtro no endpoint existente, para usuários sem rota selecionada |

Integração com a Pessoa B. `POST /rotas` guarda os pontos e as coordenadas,
`POST /viagens` inicia a viagem, `GET /viagens/hoje` lista as viagens do
organizador e `POST /checkins/validar` e `POST /checkins/presenca` usam o QR
para consultar e gravar o check-in.

Corpo do POST de GPS (coordenadas abaixo são apenas um exemplo para demonstração):

```json
{ "latitude": -26.9614, "longitude": -52.5352, "velocidade": 60 }
```

Latitude e longitude precisam ser números JSON finitos nos intervalos `[-90, 90]`
e `[-180, 180]`. `velocidade`, em km/h, é opcional/nula ou um número entre 0 e 180.
Texto, booleanos e coordenadas nulas são rejeitados. O horário `registradoEm` vem
do PostgreSQL, nunca do cliente. A viagem precisa ser de **hoje em São Paulo**,
estar `em_andamento` e pertencer a uma rota ativa. O GPS não muda o status da viagem.

Respostas: `201` na gravação; `400` para entrada inválida; `401` sem sessão válida;
`403` sem perfil/vínculo/propriedade; `404` para rota/viagem inexistente; `409` para
viagem que não aceita GPS. Uma viagem existente sem sinal retorna **200** com
`disponivel: false`, motivo, mensagem e `localizacao: null`. Erro da API é tratado
separadamente pela interface.

`GET /viagens/:id/localizacao` retorna `disponivel`, `motivo`, `message`,
`consultadoEm`, `ultimaAtualizacao`, `expiraEm`, `validadeSegundos` e `localizacao`.
O dashboard acrescenta `previsoes` para os pontos da rota. Para um ponto já
percorrido, devolve `motivo: 'ponto_percorrido'` e `minutos: null`. Posições
antigas ficam no histórico, sem aparecer como posição atual. O histórico é
ordenado por `registrado_em` e `id`.

### Como funcionam o mapa e a previsão

1. O dashboard consulta a API a cada **5 segundos**; a lista de rotas, a cada 15.
   Há limite de 10 segundos por requisição, sem sobrepor consultas. Trocar de rota
   cancela a chamada anterior e impede que uma resposta atrasada troque os dados.
2. Leaflet mantém o mapa e move o mesmo marcador do ônibus. Os pontos são
   numerados pela ordem cadastrada; o ponto selecionado fica destacado. O usuário
   pode mover/ampliar o mapa e usar **Enquadrar mapa**. A atribuição ao OSM fica
   visível. Nomes de pontos são inseridos como texto, sem interpretar HTML.
3. Sem posição, com dados inválidos, viagem fora do dia/inativa ou **30 segundos
   sem atualização**, o marcador do ônibus e a previsão são retirados. Os pontos
   cadastrados e as passagens já confirmadas da viagem permanecem visíveis.
   Um relógio no navegador também vence o sinal
   sem esperar pela próxima resposta da API. A última atualização permanece
   identificada como histórico, quando disponível.
4. A distância usa a fórmula de **Haversine**, com raio terrestre de 6.371 km.
   `minutos = teto(distânciaEmKm / velocidadeEmKmH × 60)`. A até 50 metros, a tela
   informa **Próximo ao ponto** quando a passagem ainda não foi confirmada.
   Sem coordenadas do destino ou sem velocidade
   positiva, não se inventa uma previsão distante. Velocidade zero mantém o mapa,
   mas deixa a previsão distante indisponível.
5. O destino inicial é o ponto do check-in confirmado; na ausência de check-in,
   usa o ponto padrão do vínculo com a rota. Quem informou que não vai não recebe
   um ponto automaticamente. O organizador começa pelo primeiro ponto. Escolher
   outro destino no mapa **não grava nem altera o check-in**.
6. Para confirmar uma passagem, o backend compara posições consecutivas da
   viagem. O segmento deve cruzar a até 50 m do ponto em um sentido compatível
   com a ordem da rota, e o ônibus precisa avançar 15 m além desse cruzamento.
   A tela então exibe **Ônibus já passou pelo ponto**. A passagem é reconstruída
   do histórico da viagem, inclusive após recarregar a tela ou recuperar o
   sinal. Uma nova viagem começa com um histórico próprio.

Para pontos à frente, a estimativa em linha reta usa a velocidade atual, sem
considerar o caminho pelas ruas, o trânsito ou as paradas. A detecção de
passagem também aproxima o trajeto entre leituras. Lacunas de pelo menos 30 s
ou saltos implausíveis deixam a passagem sem confirmação. Em retornos fechados
ou vias paralelas muito próximas, sem traçado viário, a estimativa do cruzamento
pode ser imprecisa. Quando a viagem termina no ponto e o ônibus não segue
adiante, a tela ainda mostra **Próximo ao ponto**.
O PDF não define algoritmo, intervalo ou limite de perda de sinal; 5 s, 30 s,
50 m e o limite de velocidade são decisões documentadas desta implementação.
O simulador também percorre segmentos retos entre os pontos, sem traçar ruas.
Os tiles precisam de internet; uma falha no mapa de fundo gera aviso próprio.

Referências técnicas: [Leaflet 1.9.4](https://leafletjs.com/reference-1.9.4.html) e
[política de uso dos tiles OSM](https://operations.osmfoundation.org/policies/tiles/).
Não há download em massa nem pré-carregamento de tiles.

### Instalação e execução (PowerShell)

Pré-requisitos: Node.js **24 LTS** (validado com 24.22.3), npm e PostgreSQL
(validado com 16.16). Os executáveis `node`, `npm` e `psql` devem estar no PATH.
Execute os comandos a partir da pasta do repositório, `transporteUniversitario`.

Para um banco novo:

```powershell
psql -U postgres -d postgres -c "CREATE DATABASE transporte_universitario;"
psql -U postgres -d transporte_universitario -v ON_ERROR_STOP=1 -f backend/database/schema.sql
```

Para atualizar um banco existente anterior à Pessoa B, aplique a migration
do QR code. Use `001_campos_usuario.sql` apenas se ainda estiver com a versão
anterior das colunas de usuário. Um banco criado pelo schema atual já tem
essas colunas.

```powershell
# Somente se faltarem as colunas extras dos usuários:
psql -U postgres -d transporte_universitario -v ON_ERROR_STOP=1 -f backend/database/alteracoes/001_campos_usuario.sql
# Somente se a viagem ainda não tiver a coluna do QR code:
psql -U postgres -d transporte_universitario -v ON_ERROR_STOP=1 -f backend/database/alteracoes/002_checkin.sql
```

Use o nome e o usuário do seu banco nos parâmetros `-d` e `-U`. Neste
ambiente o banco do `.env` é `transporte` e já contém as duas mudanças.

Terminal do backend:

```powershell
cd backend
npm ci
# Somente se ainda não existir .env:
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# Edite DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD e JWT_SECRET no .env.
# Gere um segredo, por exemplo, com:
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
# Para carregar a demonstração em um banco de aplicativo recém-preparado:
npm run seed
$env:HOST = '127.0.0.1'
npm run dev
```

O segredo gerado deve ser usado apenas em `backend/.env`, que é ignorado pelo Git.
Não o inclua em documentação nem envie ao navegador. O backend usa a porta 3333.
Confira `http://localhost:3333/api/health`.

Em outro terminal:

```powershell
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Abra `http://localhost:5173`, faça login e acesse **Dashboard**. O proxy já existente
encaminha `/api` para a porta 3333. Para conferir o build, use `npm run build` em
`frontend`; para servir o build fora do Vite de desenvolvimento, configure também
um proxy `/api` para o backend. O `vite preview` sozinho não fornece a API.

No ambiente em uso, `backend/.env` aponta para o banco `transporte` do PostgreSQL
local. As tabelas já foram inicializadas a partir de `schema.sql`, incluindo a
estrutura de `001_campos_usuario.sql` e `002_checkin.sql`. Para reabrir a
aplicação nessa máquina, use o `.env` existente e inicie os dois serviços pelos
comandos acima. Se `node` não estiver no PATH, execute na raiz do repositório,
em cada PowerShell, antes de entrar em `backend` ou `frontend`:

```powershell
$env:Path = (Resolve-Path '..\.tools\node-v24.22.3-win-x64').Path + ';' + $env:Path
```

### Reutilizar o ambiente portátil desta máquina

Nesta máquina, a validação deixou Node e PostgreSQL em `../.tools`, **fora do
repositório e do Git**. É possível reutilizar
esses executáveis sem instalar serviços no Windows. Essa pasta não faz parte da
entrega aos colegas; em outra máquina, use os pré-requisitos da seção anterior.

Partindo da raiz `transporteUniversitario`, no terminal do backend:

```powershell
$ferramentasTransporte = (Resolve-Path '..\.tools').Path
$env:Path = "$ferramentasTransporte\node-v24.22.3-win-x64;$ferramentasTransporte\pgsql\bin;" + $env:Path
pg_ctl -D "$ferramentasTransporte\pgdata-pessoa-d" status
if ($LASTEXITCODE -ne 0) {
    pg_ctl -D "$ferramentasTransporte\pgdata-pessoa-d" -l "$ferramentasTransporte\postgres-pessoa-d.log" -o '-h 127.0.0.1 -p 55432' -w start
}
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '55432'
$env:DB_NAME = 'transporte_pessoa_d_demo'
$env:DB_USER = 'postgres'
$env:DB_PASSWORD = ''
$env:JWT_SECRET = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
# Para o banco portátil de demonstração criado antes da Pessoa B:
psql -h 127.0.0.1 -p 55432 -U postgres -d $env:DB_NAME -v ON_ERROR_STOP=1 -f backend/database/alteracoes/002_checkin.sql
cd backend
# Popula o banco portátil apenas se ainda estiver vazio.
npm run seed
npm run dev
```

Esse PostgreSQL temporário aceita conexões locais sem senha e escuta apenas em
`127.0.0.1:55432`. Use-o somente para os dados de demonstração. No terminal do
frontend, também partindo da raiz do repositório:

```powershell
$env:Path = (Resolve-Path '..\.tools\node-v24.22.3-win-x64').Path + ';' + $env:Path
cd frontend
npm run dev
```

No terminal do simulador, acrescente o mesmo Node ao PATH antes dos comandos da
próxima seção. Ao terminar, pare frontend/backend e encerre o PostgreSQL portátil:

```powershell
# No terminal que definiu $ferramentasTransporte:
pg_ctl -D "$ferramentasTransporte\pgdata-pessoa-d" -m fast -w stop
```

### Dados de demonstração e simulador

O seed inicializa um banco de demonstração com o schema aplicado. As inserções
rodam em uma transação. Se o banco já contém usuários, o comando informa que
os dados foram preservados e não insere uma nova cópia.

```powershell
cd backend
npm run seed
```

O seed cria as rotas Xaxim → Unochapecó e Xaxim → UFFS / IFSC e a rota curta
**Demonstração**, com os pontos Praça, Trevo e Terminal de validação. A viagem
de hoje da rota Demonstração fica em andamento, com o check-in da Eduarda no
Trevo e o histórico de GPS vazio. Os identificadores são gerados pelo banco.
As contas de demonstração incluem `organizador@transporte.com`, `bruno@aluno.com`,
`ana@aluno.com`, `camila@aluno.com`, `diego@aluno.com` e `eduarda@aluno.com`, com a senha de teste
`123456` definida no próprio seed. **São dados de demonstração**, não credenciais
de uso real. O seed passou a usar a data de São Paulo explicitamente, pois a
conexão Sequelize usa UTC e `CURRENT_DATE` podia criar a viagem do dia seguinte.
Em um banco que já recebeu o seed antigo, execute `npm run seed:demonstracao`
na pasta `backend` para cadastrar só essa rota com as contas existentes. Se
a rota já existir, o comando preserva os dados cadastrados. Em outro dia,
use **Iniciar viagem de hoje** na tela **Nova Rota**.
Se a rota já estiver cadastrada com as coordenadas antigas do Terminal, aplique
`backend/database/alteracoes/005_atualizar_terminal_demonstracao.sql` no banco do backend.

No terminal do simulador, em `backend`, informe credenciais sem colocá-las no
histórico de comandos:

```powershell
$credencialGps = Get-Credential -Message 'Conta do organizador da rota'
$env:GPS_EMAIL = $credencialGps.UserName
$env:GPS_SENHA = $credencialGps.GetNetworkCredential().Password
$env:GPS_API_URL = 'http://localhost:3333/api'
try {
    npm run simular-gps -- --listar-rotas
    $rotaGps = Read-Host 'Informe o ID de uma rota com viagem em andamento'
    npm run simular-gps -- --rota $rotaGps --intervalo 2000 --velocidade 60 --continuar
} finally {
    Remove-Item Env:GPS_EMAIL, Env:GPS_SENHA -ErrorAction SilentlyContinue
    Remove-Variable credencialGps -ErrorAction SilentlyContinue
}
```

Também é possível usar `GPS_TOKEN` de um organizador, mantido apenas no ambiente,
em lugar de e-mail/senha. Não passe senha ou token nos argumentos da linha de
comando. `GPS_ROTA_ID` substitui `--rota`, e `--envios 10` limita a quantidade de
atualizações. `npm run simular-gps -- --help` mostra as opções. Intervalo aceito:
500 a 15.000 ms; velocidade: 1 a 180 km/h. A rota precisa ter pelo menos dois
pontos com coordenadas válidas e diferentes. Com `--continuar`, o ônibus segue
no rumo do último trecho até você interromper os envios com **Ctrl+C**. A opção
`--passar-ultimo-ponto` encerra o trajeto 100 metros depois da última parada.
Na rota Demonstração, com os parâmetros acima, a passagem pelo Terminal ocorre
cerca de 1 minuto e 20 segundos depois do início da simulação. A viagem precisa
estar em andamento.

Para testar com uma rota nova, faça login como organizador em
`http://127.0.0.1:5173` e abra **Nova Rota**. Cadastre três pontos em ordem, com
latitude e longitude e um prazo de check-in futuro. Por exemplo, para uma
simulação curta em Xaxim, cadastre os pares
`(-26.9614, -52.5352)`, `(-26.9614, -52.5370)` e `(-26.9614, -52.5410)`.
Inicie a viagem e mantenha o QR aberto. Em outra sessão do navegador, entre
como aluno e faça o **Check-In** pelo QR escolhendo o ponto intermediário.
O primeiro check-in associa o aluno à rota. Abra o **Dashboard**, selecione a
rota cadastrada, liste as rotas no terminal do organizador e simule o ID
exibido. Confira o marcador, a previsão, a mensagem de passagem e o alerta
de GPS após parar o envio.

### Oito testes manuais da Pessoa D

Prepare o banco com o seed no dia do teste, mantenha o backend na porta 3333
e acesse o frontend em `http://127.0.0.1:5173`. A rota 1 do seed está em
andamento e o Bruno está vinculado a ela. Em um terminal PowerShell, obtenha
as duas sessões de demonstração e localize a viagem sem depender do ID fixo.

```powershell
$apiDemo = 'http://127.0.0.1:3333/api'
$orgDemo = Invoke-RestMethod "$apiDemo/auth/login" -Method Post -ContentType 'application/json' -Body (@{email='organizador@transporte.com'; senha='123456'} | ConvertTo-Json)
$alunoDemo = Invoke-RestMethod "$apiDemo/auth/login" -Method Post -ContentType 'application/json' -Body (@{email='bruno@aluno.com'; senha='123456'} | ConvertTo-Json)
$authOrg = @{Authorization="Bearer $($orgDemo.token)"}
$authAluno = @{Authorization="Bearer $($alunoDemo.token)"}
$viagemDemo = (Invoke-RestMethod "$apiDemo/dashboard?rotaId=1" -Headers $authAluno).viagem.id
$urlGps = "$apiDemo/viagens/$viagemDemo/localizacao"
$posicaoDemo = @{latitude=-26.9614; longitude=-52.5352; velocidade=60} | ConvertTo-Json
```

1. **Receber localização.** Com o simulador parado, envie um POST usando o
   organizador dono da rota. Espere HTTP 201 e confira `viagemId`, latitude,
   longitude, velocidade e `registradoEm` na resposta.

   ```powershell
   $registroDemo = Invoke-WebRequest $urlGps -UseBasicParsing -Method Post -Headers $authOrg -ContentType 'application/json' -Body $posicaoDemo
   $registroDemo.StatusCode
   $registroGps = ($registroDemo.Content | ConvertFrom-Json).localizacao
   $registroGps
   ```

2. **Consultar a posição mais recente.** Envie outra posição e, em menos de
   30 segundos, consulte como Bruno no mesmo bloco. Espere `disponivel: true`,
   ID e longitude do segundo registro.

   ```powershell
   $segundaPosicao = @{latitude=-26.962; longitude=-52.536; velocidade=60} | ConvertTo-Json
   $segundoGps = (Invoke-RestMethod $urlGps -Method Post -Headers $authOrg -ContentType 'application/json' -Body $segundaPosicao).localizacao
   $consultaGps = Invoke-RestMethod $urlGps -Headers $authAluno
   $consultaGps.disponivel
   $consultaGps.localizacao
   $consultaGps.localizacao.id -eq $segundoGps.id
   ```

3. **Simulador.** Em outro terminal, dentro de `backend`, configure as
   credenciais do organizador conforme a seção anterior e execute
   `npm run simular-gps -- --rota 1 --intervalo 2000 --velocidade 60`. O
   terminal conta os envios e imprime coordenadas diferentes.
4. **Mapa interativo.** Entre como Bruno, abra o **Dashboard** e mantenha o
   simulador rodando. Em aproximadamente 5 segundos o marcador BUS se move.
   Use zoom, abra um ponto e confira a atribuição OpenStreetMap.
5. **Previsão.** No mesmo dashboard, acompanhe a previsão para o Posto Alfa
   enquanto o veículo se aproxima. Ela aparece em minutos inteiros e pode
   permanecer igual entre duas atualizações devido ao arredondamento.
   Próximo ao ponto, aparece **Próximo ao ponto**. Deixe o simulador seguir
   após o Posto Alfa. A previsão muda para **Ônibus já passou pelo ponto**
   e permanece assim enquanto o ônibus se afasta. Selecione o **Trevo
   Cordilheira Alta** para ver que o próximo ponto continua com previsão.
   Use uma viagem nova para repetir a aproximação. Rodar novamente o
   simulador na mesma viagem mantém as passagens já confirmadas.
6. **Localização indisponível.** Pressione Ctrl+C no terminal do simulador
   e espere 30 segundos após o último envio. Espere a mensagem **Localização
   indisponível no momento**, sem marcador BUS e sem estimativa. No terminal
   da API, `(Invoke-RestMethod $urlGps -Headers $authAluno).motivo` deve
   retornar `sinal_desatualizado`. Reinicie o simulador para ver a recuperação.
7. **Dashboard e check-in.** Confira com Bruno o status **Confirmado**, o
   Posto Alfa, **Retorno no ônibus: Não** e os avisos geral e da rota. Como
   organizador em outra janela, abra **Nova Rota**, cadastre dois pontos
   com coordenadas e um prazo futuro, e inicie a viagem. Para reproduzir a
   demonstração, use Praça (`-26.9614`, `-52.5352`) e Trevo (`-26.9681`,
   `-52.5419`). Abra **Check-In**
   como aluno, leia o QR exibido pelo organizador, selecione o ponto e
   confirme. A câmera exige permissão do navegador e funciona em loopback ou
   em uma página HTTPS. Volte ao **Dashboard**, selecione essa rota e confira ponto e
   retorno. Leia o QR novamente e altere o ponto antes do prazo. O destino
   padrão da previsão deve acompanhar a alteração. Para testar sem câmera,
   execute o cenário de integração B/D em `npm run test:integracao`.
8. **Controle de acesso.** Em janela privada anônima, abra o dashboard e
   confira o redirecionamento ao login. Execute os comandos abaixo no
   terminal com as variáveis dos testes 1 e 2. Espere 401 sem token e 403
   quando um aluno tenta publicar GPS.

   ```powershell
   try { Invoke-WebRequest $urlGps -UseBasicParsing } catch { [int]$_.Exception.Response.StatusCode }
   try { Invoke-WebRequest $urlGps -UseBasicParsing -Method Post -Headers $authAluno -ContentType 'application/json' -Body $posicaoDemo } catch { [int]$_.Exception.Response.StatusCode }
   ```

### Roteiro para apresentar ao professor

1. Prepare um banco descartável, aplique o schema e execute o seed no dia da
   apresentação. Inicie backend e frontend.
2. Entre como **Bruno**. Mostre o check-in Confirmado, o ponto Posto Alfa e
   **Retorno no ônibus: Não**, além dos avisos geral e da rota.
3. Inicie o simulador como organizador da rota 1. Após até 5 segundos, mostre o
   marcador BUS se deslocando desde a Praça Frei Bruno e a previsão até o Posto
   Alfa. Ao chegar a até 50 m, a mensagem muda para **Próximo ao ponto**.
4. Selecione outro ponto para consultar a previsão. Explique que isso não muda
   o check-in, e apresente as limitações da estimativa em linha reta.
5. Abra o sistema em largura de celular. Mostre o menu, os cards e o mapa.
6. Interrompa o simulador com Ctrl+C. Após 30 segundos do último registro (com
   até cerca de 1 segundo para o relógio visual), o ônibus desaparece, a previsão
   é retirada e aparece **Localização indisponível no momento**. Reinicie o
   simulador para demonstrar a recuperação automática.
7. Entre como **Camila** para mostrar Não utilizará e como **Diego** para mostrar
   Pendente. Se desejar, use outra janela como organizador para enviar um aviso
   na tela existente e observe sua chegada automática ao dashboard do aluno.
8. Mostre a integração com a Pessoa B em uma rota com prazo de check-in ainda
   aberto. Inicie a viagem, exiba o QR, confirme o embarque como aluno e volte
   ao dashboard para mostrar como o ponto escolhido alimenta a previsão.

### Testes reproduzíveis

```powershell
# Dentro de backend:
npm test
# Use um PostgreSQL de testes. O usuário precisa poder criar schemas.
# Se houver senha, configure a URL localmente sem registrá-la em arquivos versionados.
$env:TEST_DATABASE_URL = 'postgresql://postgres@127.0.0.1:5432/transporte_testes'
npm run test:integracao
Remove-Item Env:TEST_DATABASE_URL

# Dentro de frontend:
npm test
npm run build
npm run lint
```

Os testes de integração criam um schema aleatório `pessoa_d_test_*`, aplicam o
schema original e removem **somente esse schema** ao terminar. Os dados do
teste ficam nesse schema. A URL precisa apontar para um banco de testes já
criado e ter permissão para criar schemas.

Os testes do frontend iniciam Vite na porta 5174 e usam Edge em Windows. Em outro
sistema, instale Chromium com `npx playwright install chromium`. Também é possível
selecionar um canal instalado com `PLAYWRIGHT_CHANNEL`. As chamadas HTTP e os tiles
são controlados nesses testes; React, Leaflet, timers e o navegador são reais.
O teste completo com seed, API e tiles reais foi executado adicionalmente na
validação desta entrega. Resultados gerados ficam ignorados pelo Git.

### Resultados da validação

Validação do rebase realizada em **30/11/2026**, com Node 24.22.3, PostgreSQL 16.16,
Vite 8.3.7 e Microsoft Edge em Windows:

| Verificação executada | Resultado |
|---|---|
| `npm ci` nos dois projetos | Instalação limpa aprovada com os lockfiles combinados |
| Inicialização, schema, migration e seed | Backend conectado, frontend HTTP 200, schema atual aplicado em testes e `002_checkin.sql` aplicada numa cópia de banco anterior |
| `backend: npm test` | 14/14 testes unitários aprovados |
| `backend: npm run test:integracao` | 14 cenários aprovados, incluindo cadastro, QR, alteração antes do prazo, bloqueio após o prazo e leitura no dashboard e painel de passageiros |
| `frontend: npm test` | 15/15 testes de navegador aprovados, incluindo redimensionamento desktop/celular |
| `frontend: npm run build` | Build de produção aprovado |
| `frontend: npm run lint` | Nenhum erro. Avisos preexistentes nos efeitos de `Avisos.jsx` e `CadastroRotas.jsx` |
| Fluxo completo com API e PostgreSQL reais | Login, status e retorno do seed, avisos, GPS, movimento, previsão e expiração real em 30 s aprovados |
| Rota nova pelo navegador, da Pessoa B à D | Cadastro de coordenadas, início da viagem, leitura do QR com câmera virtual, check-in e alteração, previsão para o ponto escolhido, deslocamento e expiração aprovados |
| OpenStreetMap real | 19 respostas de tiles com HTTP 200. Atribuição conferida |
| Inspeção visual | Desktop e celular, sem rolagem horizontal; marcadores reenquadrados ao redimensionar |

O build emite um aviso de tamanho do bundle (aproximadamente 924 kB antes de
gzip e 299 kB comprimido). O build e os testes de navegador passaram.

No PostgreSQL 19 configurado em `backend/.env`, a inicialização criou oito
tabelas com 12 chaves estrangeiras validadas. O seed inseriu seis contas, duas
rotas, quatro pontos, duas viagens e os vínculos, check-ins e avisos de
demonstração. A segunda execução preservou os dados. Dois fluxos rodaram sobre
o banco `transporte` com a aplicação real. O primeiro usou a rota de Xaxim para
a Unochapecó. O segundo cadastrou uma rota pela interface, realizou check-in
por QR, executou o simulador com o ID retornado e validou aviso, previsão,
ponto percorrido e expiração do GPS. A outra rota manteve seus próprios dados.
Após recarregar a página e reiniciar o backend, o aviso, o check-in, o horário
do último GPS e a passagem confirmada continuaram disponíveis.

### Requisitos e arquivos

| Requisito | Implementação | Arquivos principais | Status | Validação |
|---|---|---|---|---|
| RF03 — Dashboard | Viagem, GPS, previsão, check-in e avisos na página inicial | `Home.jsx`, `DashboardController.js`, `Monitoramento.js`, `AvisosDashboard.jsx` | Atendido | Integração HTTP/PostgreSQL e testes de navegador |
| RF04 — Localização em mapa | POST/GET autenticados, marcador e polling | `LocalizacaoController.js`, `MapaOnibus.jsx`, `useAtualizacao.js`, `simularGps.js` | Atendido | Coordenadas, associação à viagem, movimento e recuperação do GPS |
| RF05 — Previsão | Haversine + velocidade, destino selecionável, ausência de dados explícita | `utils/monitoramento.js`, `Home.jsx` | Atendido, com aproximação documentada | Distância conhecida no equador, velocidade ausente/zero e ponto sem coordenadas |
| Caso 4 — Mapa e falha do GPS | Leitura sem escrita; expiração em 30 s e mensagem oficial | Controllers, `monitoramento.js`, `MapaOnibus.jsx`, `Home.jsx` | Atendido | Snapshot do banco antes/depois da leitura, expiração e retomada |
| RF10 / caso 5 — Consumo de avisos | Reutiliza avisos da C, inclusive atualização automática | `AvisosDashboard.jsx`, `AvisoController.js` | Integração atendida | Filtros, publicação e tratamento independente de falha |
| Casos 2/3 — Reflexo do check-in | Leitura do status, ponto e retorno gravados pela B | `DashboardController.js`, `Monitoramento.js`, `Home.jsx` | Integração atendida | Criação e alteração pela API de QR refletidas no dashboard, com prazo verificado |
| RF01 / caso 6 — Controle de acesso | JWT, papel, propriedade e vínculo nas novas APIs | `routes/index.js`, controllers | Atendido nas novas funcionalidades | 401/403, isolamento de rotas, guard e sessão expirada |

Arquivos criados:

- `backend/src/models/Monitoramento.js`: consultas parametrizadas às tabelas existentes.
- `backend/src/utils/monitoramento.js`: data local, validação, acesso, distância, previsão e validade do GPS.
- `backend/src/controllers/DashboardController.js`: consulta da viagem e do check-in do dia.
- `backend/src/controllers/LocalizacaoController.js`: recebimento e consulta de GPS.
- `backend/scripts/simularGps.js`: simulação autenticada, configurável e interrompível.
- `backend/test/monitoramento.test.js` e `backend/test/integracao.test.js`: regras e integração real.
- `frontend/src/hooks/useAtualizacao.js`: polling, timeout e descarte de respostas antigas.
- `frontend/src/components/MapaOnibus.jsx` e `MapaOnibus.css`: mapa, marcadores, atribuição e responsividade.
- `frontend/src/components/AvisosDashboard.jsx`: visualização de avisos pelo aluno e organizador.
- `frontend/playwright.config.js` e `frontend/test/dashboard.spec.js`: testes do navegador.

Arquivos modificados:

- `backend/src/routes/index.js`: registro das quatro novas rotas da API.
- `backend/src/controllers/RotaController.js` e `frontend/src/pages/CadastroRotas.jsx`: cadastro de coordenadas em pares e exibição do status da viagem.
- `backend/src/controllers/ViagemController.js` e `CheckInController.js`: início da viagem com QR, acesso às rotas do organizador e prazo de check-in coerente com o dashboard.
- `backend/src/controllers/AvisoController.js`: avisos gerais, filtro por rota e verificação de vínculo ou propriedade nos avisos da rota.
- `backend/scripts/seed.js`: cria os dados iniciais em transação, preserva um banco populado e usa a data de São Paulo nas viagens.
- `backend/package.json`: comandos de simulador e testes; sem novas dependências.
- `backend/src/server.js`: permite iniciar a demonstração em loopback usando `HOST`.
- `frontend/src/pages/Home.jsx`: substituição do conteúdo provisório pelo dashboard.
- `frontend/src/components/menu.js`: rótulo Dashboard para a rota inicial já existente.
- `frontend/package.json` e `package-lock.json`: Leaflet, Playwright e comando de teste.
- `frontend/.gitignore`: ignora relatórios/artefatos dos testes.
- `README.md`: análise, decisões, contratos, execução, roteiro e relatório.

### Dependências pendentes e limites

- **Pessoa B:** integração de cadastro, início de viagem e check-in por QR
  disponível. O fluxo recebido confirma ou altera presença, ponto e retorno.
  Informar ausência diretamente nessa tela permanece fora do escopo da D.
- **Pessoa A:** não há dependência pendente encontrada para a Pessoa D.
- **Pessoa C:** avisos, passageiros e seed disponíveis. A listagem de avisos
  por rota verifica vínculo ou propriedade. A listagem administrativa de
  passageiros continua com as permissões da Pessoa C.
- **Dados reais:** cadastre coordenadas para mostrar os pontos no mapa e
  calcular previsões. Pontos antigos que tenham apenas nomes precisam receber
  coordenadas antes de serem usados como destino de previsão.
- **Ambiente:** Node/PostgreSQL foram usados de forma portátil para validação,
  fora do repositório, sem instalação de serviços do Windows. Nenhum `.env` com
  credenciais reais foi criado. Configure seu ambiente antes do uso normal.
- **Estimativa e mapa:** limites de linha reta descritos acima; tiles dependem
  de internet e do serviço público OSM. A localização real de um dispositivo e
  precisão em trânsito não foram testadas, pois não há GPS físico conectado.
  A leitura do QR foi testada no Edge com câmera virtual e decodificador real.
  O teste não cobre permissões nem comportamento de câmeras físicas em celulares.

### Preparar commit e publicação

Depois da revisão, confira o stage antes de publicar a branch da entrega
`feat/pessoa-d-monitoramento`. O backup do rebase é local.

```powershell
git switch feat/pessoa-d-monitoramento
git add -- README.md backend/package.json backend/scripts/seed.js backend/scripts/simularGps.js backend/src/controllers/AvisoController.js backend/src/controllers/CheckInController.js backend/src/controllers/DashboardController.js backend/src/controllers/LocalizacaoController.js backend/src/controllers/RotaController.js backend/src/controllers/ViagemController.js backend/src/models/Monitoramento.js backend/src/routes/index.js backend/src/utils/monitoramento.js backend/test
git add -- frontend/.gitignore frontend/package.json frontend/package-lock.json frontend/playwright.config.js frontend/src/components/menu.js frontend/src/components/AvisosDashboard.jsx frontend/src/components/MapaOnibus.css frontend/src/components/MapaOnibus.jsx frontend/src/hooks/useAtualizacao.js frontend/src/pages/CadastroRotas.jsx frontend/src/pages/Home.jsx frontend/test
git diff --cached --check
git diff --cached --stat
git commit -m "feat: integra dashboard e GPS da Pessoa D às viagens e ao check-in"
git push -u origin feat/pessoa-d-monitoramento
```
