# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [0.2.0] - 2026-12-01

### Adicionado
- Despesas recorrentes: mensal, semanal ou anual, com nº de parcelas ("Parcela do carro (12/48)"), data final e lançamento automático por gatilho diário. Parcelas atrasadas são lançadas ao salvar.
- Importação do extrato do cartão em CSV, com revisão "Dividir / Só meu / Ignorar", sugestão de categoria, memória da última decisão por estabelecimento e proteção contra duplicados.
- Modo demonstração com recorrências e extrato de exemplo.
- Testes automatizados (`npm test`), CI e deploy do GitHub Pages por Actions.

### Planilha
- Coluna nova `import_id` em Despesas.
- Colunas novas `data_fim`, `parcelas_total` e `parcelas_geradas` em Recorrentes.
- Rode `setup()` de novo para acrescentá-las e instalar o gatilho diário.

## [0.1.0] - 2026-12-01

### Adicionado
- MVP: lançar, editar e apagar despesas; divisão igual, por % ou exata; saldo; acertos; lista do mês.
- Login com Google restrito a 2 e-mails; sessão de 60 dias.
