# Budget Family — instruções para o Claude

App de despesas de um casal que substituiu o Splitwise. Converse em **português**.
Contexto pessoal (nomes, saldos, pendências) fica em `CLAUDE.local.md`, só na máquina local e fora do Git.

## Arquitetura
- **App (PWA)**: `docs/` — HTML/CSS/JS puro (módulos ES), publicado no GitHub Pages
  (`https://fentanes.github.io/budget-family/`). Instalado na Tela de Início do iPhone.
- **Servidor**: `apps-script/` — Google Apps Script (V8) ligado à planilha; API JSON via `doPost`.
  Pessoas são sempre as chaves `rafael` e `esposa`; nomes e e-mails ficam na aba Config.
- **Modo demonstração**: `?demo=1` usa `docs/js/mock.js` (backend falso no localStorage).
- Lógica compartilhada app × servidor deve dar o mesmo resultado (os testes conferem):
  `docs/js/feed.js` ↔ `apps-script/Feed.js`, `merchantKey`, `splitEqual`, `refMonth`.

## Fluxo de trabalho combinado (obrigatório)
1. O usuário pede a mudança.
2. Faça na demo (`npm run serve` → `http://localhost:8000/?demo=1`), teste no tamanho de iPhone
   (390×844) em claro/escuro e pt/en, e **mostre prints** antes de publicar.
3. O usuário aprova.
4. Commit + push na `main`. O GitHub publica tudo sozinho:
   - `CI` roda `npm run check` e `npm test`;
   - `Deploy GitHub Pages` publica `docs/`;
   - `Deploy Apps Script` publica `apps-script/` com clasp (Secrets `CLASPRC_JSON`,
     `CLASP_JSON`, `DEPLOYMENT_ID`; mantém a mesma URL `/exec`). Veja SETUP.md passo 9.
- Nunca publique sem aprovação. Correções de bug de algo já aprovado podem ir direto, avisando.
- Atualize `CHANGELOG.md` e, ao mudar arquivos do app, a versão do cache em `docs/sw.js` (`bf-vNN`)
  e a lista `SHELL` se criar arquivo novo.

## Comandos
- `npm test` (47+ testes), `npm run check` (sintaxe de tudo), `npm run serve`.
- `npm run deploy` publica o servidor pelo Mac (alternativa ao workflow).

## Armadilhas já encontradas
- **Apps Script não aceita literais BigInt** (`0n`): use `BigInt(0)` (ver `apps-script/Push.js`).
- **`init()` roda via `queueMicrotask`** no fim do carregamento de `docs/js/app.js`: as telas usam
  funções/constantes definidas mais abaixo. Prefira `function` a `const x = () =>` para helpers
  usados no render (bug 0.6.1: tela branca ao abrir na aba Conta).
- `navigator.serviceWorker.ready` nunca resolve sem service worker: use `getRegistration()`.
- GitHub Pages guarda arquivos por até 10 min; depois de publicar, o iPhone pode ver a versão antiga.
- Strings com `${t('...')}` precisam estar em template literal (crase), não em aspas simples.
- Colunas novas na planilha entram no fim de `HEADERS` (Config.js); `ensureHeaders_` cria sozinho.

## Funcionalidades e onde estão
- Abas Amigos · Grupos · Atividade · Conta (`app.js`: `TABS`, `friendsView`, `activityView`, `accountView`).
- Idioma pt/en: `docs/js/i18n.js` — `t('texto em português', vars)`; chave = texto em pt.
- Ajuda (tutorial): `docs/js/help.js`. Fale conosco: constante `CONTACT_EMAIL` em `app.js`.
- Puxar para atualizar: `initPullToRefresh()` em `app.js`.
- Editar o próprio nome: ação `updateProfile` (grava `nome_<pessoa>` na aba Config).
- Avisos no iPhone (Web Push): `apps-script/Push.js` (VAPID ES256 em JS puro, push sem conteúdo,
  "caixa" por pessoa em Script Properties) + `docs/sw.js` (evento `push` busca `pushInbox`).
  Disparados em `saveExpense_`, `saveSettlement_` e `importExpenses_` via `notifyOther_`.
- Importar do Splitwise: `docs/js/splitwise.js` (parser) + `splitwise-ui.js` + `importSplitwise_`
  (Import.js). `import_id` começa com `sw:` e não duplica.
- **Mês de referência** (`mes_ref`): grupos do Splitwise com mês no nome ("Casa Abril 2025")
  aparecem naquele mês mesmo com data diferente (`refMonth` / `refMonth_`).

- **Dono do lançamento** (`ownerOf` em `docs/js/rules.js` ↔ `ownerOf_` em `apps-script/Rules.js`): só ele
  edita/exclui (erro `NOT_OWNER`; não use `FORBIDDEN`, que no app desloga). Importado/recorrência → quem pagou.
- **Histórico e Lixeira**: `apps-script/History.js` (aba `Historico`, criada sozinha; `logChange_`, `deleteRecord_`,
  `restore_`, `listTrash_`). Exclusões devolvem `undo` (id do histórico) para o "Desfazer".
- **Configurações de grupo**: Script Property `grupos_cfg` `{ nome: { icone, pct (parte do Rafael), moeda, arquivado } }`,
  ação `saveGroup`; chega no app como `feed.gruposCfg`.
- **Sem internet**: fila `bf.queue` em `ui.js` (`mutate` → `enqueue`, `flushQueue`); o servidor ignora reenvios pelo
  `req_id` (`idempotent_`, CacheService 6 h). Para testar: `localStorage['bf.debug.offline'] = '1'`.

## Dados pessoais
- `split-files/` (CSVs exportados do Splitwise) e `Prints Whatsapp/` ficam fora do Git (`.gitignore`).
- O repositório é público: nunca commite valores, saldos, nomes ou e-mails reais em docs ou testes.
