# Budget Family

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)
[![Deploy GitHub Pages](../../actions/workflows/pages.yml/badge.svg)](../../actions/workflows/pages.yml)

Substituto do Splitwise para um casal. É um PWA instalável no iPhone, e os dados ficam numa Google Sheet de vocês.

**Demonstração:** abra o site com `?demo=1` no fim da URL. O modo demo usa dados falsos guardados só no seu navegador; nada vai para a planilha.

## O que faz

- **Despesas** com divisão igual, por percentual ou em valores exatos.
- **Lista contínua** de todos os meses, com busca, grupos (ex.: "Férias Rio"), gráfico por categoria e aviso de novidades lançadas pela outra pessoa.
- **Lançamento rápido:** valor, descrição e quem pagou; categoria sugerida pelo nome e o resto em "Mais opções".
- **Saldo "quem deve a quem"**, por moeda, e **acertos**.
- **Recorrentes:** parcela do carro, aluguel, assinaturas. Um gatilho diário lança cada despesa na data. Com nº de parcelas, a descrição vira "Parcela do carro (12/48)" e a regra se encerra sozinha na última. Crie pelo link "🔁 Despesa recorrente? Clique aqui" em Nova despesa; para mudar uma recorrência, abra uma despesa com 🔁 e toque em "Editar recorrência".
- **Ler recibo pela câmera:** em "Nova despesa", 📷 tira a foto do recibo e o app preenche valor total, data e loja (OCR grátis do Google Drive; a foto é descartada na hora).
- **Importar extrato do cartão (CSV):**
  - o arquivo é lido no próprio celular;
  - você marca cada compra como **Dividir**, **Só meu** ou **Ignorar**;
  - o app sugere a categoria pelo nome do estabelecimento e repete a decisão que você tomou da última vez para a mesma loja;
  - reimportar o mesmo arquivo não duplica nada;
  - funciona com extratos com ou sem cabeçalho, separados por `,` `;` ou tab, com valor único ou colunas débito/crédito, e datas em vários formatos.
- Funciona offline com os últimos dados vistos. Login com Google, só para 2 e-mails autorizados.

## Arquitetura

```
iPhone (PWA estático, GitHub Pages)  ──POST JSON──▶  Apps Script (Web App)  ──▶  Google Sheet
            │                                              │
            └──── login Google (ID token) ─────────────────┘  valida token + 2 e-mails → sessão 60 dias
```

```
apps-script/            backend, enviado com clasp
  Code.js               doGet/doPost e roteamento das ações
  Auth.js               valida o ID token e gerencia as sessões
  Config.js             esquema das abas e leitura da aba Config
  Data.js               leitura e gravação de linhas, validação
  Expenses.js           despesas, acertos, saldo, visão do mês
  Recurring.js          recorrências e gatilho diário
  Import.js             prévia e gravação do extrato
  Receipt.js            OCR do recibo (Google Drive, arquivo temporário)
  Feed.js               lista contínua, busca, grupos e novidades
  Setup.js              setup(): abas, migração de colunas, gatilho
docs/                   frontend publicado no GitHub Pages
  js/app.js             tela principal, despesas, acertos, menu
  js/ui.js              estado, bottom sheet e pedaços de formulário
  js/recurring-ui.js    telas de recorrência
  js/import-ui.js       importação e revisão do extrato
  js/receipt.js         lê total/data/loja do texto do recibo
  js/feed.js            mesma lógica do Feed.js para o modo demonstração
  js/csv.js             parser de CSV e detecção de colunas (funções puras)
  js/recurring.js       cálculo de datas e parcelas (funções puras)
  js/money.js           centavos, formatação, divisão
  js/api.js             chamadas à API e sessão
  js/mock.js            backend falso do modo ?demo=1
  samples/              extrato CSV de exemplo
tests/                  testes com node:test
.github/workflows/      CI (testes) e deploy do Pages
```

## Desenvolvimento

Requisitos: Node 22+ e Python 3, só para o servidor local.

```bash
npm install          # instala o clasp
npm test             # testes
npm run check        # checa a sintaxe de todos os .js
npm run serve        # http://localhost:8000 (use /?demo=1 sem backend)
npm run push         # envia apps-script/ para o Google
npm run deploy       # push + atualiza o Web App mantendo a mesma URL
```

A configuração inicial no Google está em **[SETUP.md](SETUP.md)**.

### Convenções

- Dinheiro é sempre calculado em **centavos inteiros**. Na divisão igual, o centavo ímpar fica com quem pagou.
- **Colunas novas na planilha entram sempre no fim.** O `setup()` acrescenta as que faltarem sem mexer nos dados.
- A lógica que existe nos dois lados (datas de recorrência, chave de estabelecimento) é testada para dar o mesmo resultado no app e no Apps Script (`tests/backend.test.mjs`).
- Commits no formato [Conventional Commits](https://www.conventionalcommits.org/pt-br/) (`feat:`, `fix:`, `docs:`...).

## API

`POST <URL /exec>` com corpo JSON enviado como `text/plain`, para não disparar o preflight de CORS:

| action | payload | retorno |
|---|---|---|
| `login` | `idToken` (na raiz) | sessão + bootstrap |
| `bootstrap` | — | me, people, moeda_padrao, categorias |
| `getMonth` | `{ month }` | expenses, settlements, totals, balance |
| `saveExpense` / `deleteExpense` | `{ expense \| id, month }` | `{ id, view }` |
| `saveSettlement` / `deleteSettlement` | `{ settlement \| id, month }` | `{ id, view }` |
| `listRecurring` | — | `{ list }` |
| `saveRecurring` / `deleteRecurring` | `{ recurring \| id, month }` | `{ id, created, list, view }` |
| `importPreview` | `{ items: [{ import_id, descricao }] }` | `{ imported, suggestions }` |
| `importExpenses` | `{ items, month }` | `{ created, skipped, view }` |

## Roadmap

- [x] MVP: despesas, divisão, saldo, acertos
- [x] Despesas recorrentes / parcelas
- [x] Importar extrato do cartão (CSV)
- [x] Ler recibo pela câmera (autopreenchimento)
- [ ] Editar categorias + relatório mensal com gráfico
- [ ] Foto de recibo no Google Drive
- [ ] Importador do histórico do Splitwise

## Licença

[MIT](LICENSE)
