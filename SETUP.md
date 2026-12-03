# Configuração no Google (passo a passo)

Tempo estimado: 30–40 minutos, uma vez só. Faça tudo logado na **sua** conta Gmail.

Você vai juntar 3 valores ao longo do caminho. Anote:

| Valor | Exemplo | Onde vai |
|---|---|---|
| Script ID | `1AbC...xyz` | `.clasp.json` |
| Deployment ID / URL `/exec` | `AKfycb...` | `.deployment-id` e `docs/js/config.js` |
| OAuth Client ID | `1234-abc.apps.googleusercontent.com` | aba **Config** e `docs/js/config.js` |

---

## 0. Pré-requisitos no Mac

1. Instale o **Node.js 22 LTS** pelo instalador de <https://nodejs.org> (o Node 22 roda no macOS 11 ou mais novo; o MacBook 2015 vai até o macOS 12, então serve).
2. No Terminal, dentro da pasta do projeto:

   ```bash
   npm install
   ```

## 1. Criar a planilha

1. Abra <https://sheets.new> e renomeie para **Budget Family**.
2. Ainda não crie abas: o script cria tudo no passo 4.
3. (Opcional) **Compartilhar** → e-mail da sua esposa → **Editor**.
   Ela não precisa disso para usar o app (o app grava pela sua conta), só para ver ou editar a planilha direto.
   Observação: quem é editor da planilha também consegue editar o script ligado a ela.

## 2. Ligar a API do Apps Script (para o clasp)

Abra <https://script.google.com/home/usersettings> e ative **Google Apps Script API**.

## 3. Ligar esta pasta ao script com clasp

1. Na planilha: **Extensões → Apps Script**. Abre o editor com um projeto vazio.
2. Renomeie o projeto (no topo) para **Budget Family**.
3. Clique na engrenagem **Configurações do projeto** e copie o **ID do script**.
4. No Terminal:

   ```bash
   cp .clasp.json.example .clasp.json
   ```

   Abra `.clasp.json` e cole o ID no lugar de `COLE_AQUI_O_ID_DO_SCRIPT`.
5. Faça login no clasp (abre o navegador; autorize com a sua conta):

   ```bash
   npx clasp login
   ```

6. Envie o código:

   ```bash
   npm run push
   ```

   Recarregue o editor do Apps Script: devem aparecer `Code`, `Auth`, `Config`, `Data`, `Expenses` e `Setup`.

## 4. Rodar o setup e preencher a aba Config

1. No editor, abra o arquivo **Setup**, escolha a função **setup** no menu do topo e clique em **Executar**.
2. O Google pede autorização. Como o app é seu e não foi verificado, aparece um aviso:
   **Avançado → Acessar Budget Family (não seguro) → Permitir**.
   As permissões pedidas são: editar *esta* planilha, acessar serviços externos (para validar o login no Google) e gerenciar gatilhos (para o lançamento diário das recorrentes).
   O `setup()` também instala o gatilho diário `runRecurring` (6h da manhã).
3. A planilha agora tem as abas **Despesas, Acertos, Recorrentes, Categorias, Config**.
4. Na aba **Config**, preencha a coluna `valor`:
   - `nome_rafael`: Rafael
   - `email_rafael`: seu Gmail
   - `nome_esposa`: o nome dela (é o que aparece no app)
   - `email_esposa`: o Gmail dela
   - `moeda_padrao`: CAD
   - `google_client_id`: deixe vazio por enquanto (passo 6)

> As chaves internas continuam `rafael` e `esposa` (iguais às colunas `parte_rafael` / `parte_esposa`); só o nome exibido muda.

## 5. Publicar o Apps Script como Web App

1. No editor: **Implantar → Nova implantação**.
2. Engrenagem ao lado de "Selecione o tipo" → **App da Web**.
3. Preencha:
   - Descrição: `v1`
   - **Executar como: Eu** (seu e-mail)
   - **Quem pode acessar: Qualquer pessoa**

   "Qualquer pessoa" é necessário porque o app chama a API sem cookies do Google. A proteção é o login: o script só aceita um ID token válido do Google de um dos 2 e-mails da aba Config.
4. **Implantar**. Copie o **ID da implantação** (`AKfycb...`) e a **URL do app da Web** (termina em `/exec`).
5. Salve o ID para os próximos deploys:

   ```bash
   echo "COLE_O_ID_AKfycb_AQUI" > .deployment-id
   ```

6. Teste: abra a URL `/exec` no navegador. Deve aparecer `{"ok":true,"data":{"app":"budget-family",...}}`.

Daqui em diante, para publicar mudanças no backend **mantendo a mesma URL**:

```bash
npm run deploy
```

(Só `npm run push` não basta: a URL `/exec` sempre roda a versão implantada.)

## 6. Criar o OAuth Client ID (login com Google)

1. Abra <https://console.cloud.google.com> → seletor de projetos → **Novo projeto** → nome `Budget Family` → Criar e selecionar.
2. Menu → **Google Auth Platform** (ou "APIs e serviços → Tela de consentimento OAuth") → **Começar**:
   - Nome do app: `Budget Family`; e-mail de suporte: o seu.
   - Público-alvo: **Externo**.
   - Dados de contato: seu e-mail. Aceite e crie.
3. Em **Público-alvo**, deixe o status **Em teste** e em **Usuários de teste** adicione os **2 e-mails**.
   (O app só pede nome e e-mail, então não precisa de verificação do Google.)
4. Em **Clientes** → **Criar cliente**:
   - Tipo: **Aplicativo da Web**; nome: `Budget Family PWA`.
   - **Origens JavaScript autorizadas** (só o domínio, sem o caminho do repositório):
     - `https://SEU-USUARIO-GITHUB.github.io`
     - `http://localhost:8000`
     - `http://localhost`
   - URIs de redirecionamento: deixe vazio.
5. Copie o **ID do cliente** (`....apps.googleusercontent.com`).
6. Cole esse ID:
   - na aba **Config** da planilha, em `google_client_id`;
   - em `docs/js/config.js`, em `GOOGLE_CLIENT_ID`.
7. Em `docs/js/config.js`, cole também a URL `/exec` do passo 5 em `API_URL`.
8. (Opcional) No editor do Apps Script, rode a função **checkConfig**. O log deve dizer `Config OK ✔`.

Uma origem nova pode levar alguns minutos para valer. Se o botão do Google mostrar erro `origin_mismatch`, espere 5 minutos.

## 7. Publicar o site no GitHub Pages

1. Crie um repositório no GitHub, por exemplo `budget-family`.
   Para usar o GitHub Pages de graça ele precisa ser **público**. Não há segredo no código: `.clasp.json` e `.deployment-id` estão no `.gitignore`, os e-mails ficam só na planilha, e a API recusa quem não está na lista.
2. No Terminal (se o repositório local ainda não tiver o remoto):

   ```bash
   git remote add origin https://github.com/SEU-USUARIO/budget-family.git
   ```

   ```bash
   git push -u origin main
   ```

3. No GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
   O workflow `.github/workflows/pages.yml` publica a pasta `docs/` a cada push que mexa nela.
4. Em 1–2 minutos o app fica em `https://SEU-USUARIO.github.io/budget-family/`.
   A aba **Actions** mostra o deploy e o CI (testes).

## 8. Instalar no iPhone (você e ela)

1. Abra a URL no **Safari**, toque em **Fazer login com o Google** e entre.
2. **Compartilhar** → **Adicionar à Tela de Início**.
3. Abra pelo ícone. O app instalado tem armazenamento próprio, então **o login é feito de novo uma vez dentro dele**. A sessão dura 60 dias.

---

## 9. Publicação automática do servidor (opcional, recomendado)

Com isto, todo push na `main` que mexa em `apps-script/` publica o servidor sozinho
(workflow `.github/workflows/apps-script.yml`), sem precisar rodar `npm run deploy` no Mac.

1. No Mac, no Terminal, copie cada arquivo (um de cada vez) para a área de transferência:
   ```bash
   pbcopy < ~/.clasprc.json
   pbcopy < ~/Documents/Claude/Projetos/"Budget Family"/.clasp.json
   pbcopy < ~/Documents/Claude/Projetos/"Budget Family"/.deployment-id
   ```
2. No GitHub: repositório → **Settings → Secrets and variables → Actions → New repository secret**.
   Crie três secrets, colando o conteúdo de cada arquivo:
   | Nome | Conteúdo de |
   |---|---|
   | `CLASPRC_JSON` | `~/.clasprc.json` |
   | `CLASP_JSON` | `.clasp.json` |
   | `DEPLOYMENT_ID` | `.deployment-id` |
3. Teste: **Actions → Deploy Apps Script → Run workflow**. Deve terminar com
   "Deploy atualizado: https://script.google.com/macros/s/…/exec".

Se um dia trocar a senha do Google ou revogar o clasp, rode `npx clasp login` no Mac e
atualize o secret `CLASPRC_JSON` com o novo `~/.clasprc.json`. Sem os secrets, o workflow
só mostra um aviso e o servidor continua precisando de `npm run deploy`.

## Dia a dia

- **Mudou o backend** (`apps-script/`): `npm run deploy`.
- **Mudou o frontend** (`docs/`): `git commit` + `git push`. O GitHub Actions publica sozinho e o app busca a versão nova quando está online.
- **Atualizou o código e há colunas novas** (veja o CHANGELOG): `npm run deploy` e depois rode `setup()` de novo no editor. Ele só acrescenta o que falta.
- **Testar no Mac**: `npm run serve` e abra <http://localhost:8000>, que usa a API de verdade. Para testar sem backend, use <http://localhost:8000/?demo=1>, que guarda dados falsos só no navegador.
- **Recorrentes não lançaram**: no editor, veja em **Acionadores** (ícone de relógio) se existe `runRecurring`; se não, rode `installTriggers`.
- **Perdeu um celular**: no editor do Apps Script rode `revokeAllSessions` (desloga todo mundo).
- **Tirar o acesso de alguém**: apague o e-mail na aba Config. Vale na próxima chamada.

## Problemas comuns

| Sintoma | Causa provável |
|---|---|
| "O e-mail … não está autorizado" | E-mail diferente na aba Config (confira maiúsculas/espaços). |
| "Preencha google_client_id na aba Config" | Faltou o passo 6.6. |
| "Token emitido para outro app" | O Client ID da aba Config é diferente do `docs/js/config.js`. |
| Mudança no script não aparece | Rodou `push` mas não `deploy`. |
| Botão do Google não aparece / `origin_mismatch` | Origem não cadastrada no passo 6.4, ou ainda propagando. |
| "Resposta inesperada do servidor" | URL errada em `API_URL` (precisa terminar em `/exec`), ou o deploy não está como "Qualquer pessoa". |
