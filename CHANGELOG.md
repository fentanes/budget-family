# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [0.4.0] - 2026-12-01

### Mudado
- Visual novo: creme quente (60%), oliva profundo (30%) e laranja tijolo (10%), com cartão de saldo em destaque, números maiores e modo escuro na mesma paleta. Ícones refeitos nas novas cores.

## [0.3.0] - 2026-12-01

### Adicionado
- Ler recibo pela câmera: em "Nova despesa", o botão 📷 tira a foto, o OCR grátis do Google Drive lê o texto e o app preenche valor total, data e loja. A foto não é guardada (o arquivo temporário é apagado na hora).
- "🔁 Despesa recorrente? Clique aqui" dentro de "Nova despesa" transforma o lançamento numa recorrência.
- Despesa lançada por recorrência tem o atalho "Editar recorrência".

### Mudado
- A lista de recorrências saiu da tela principal e foi para o menu (toque na sua inicial).

### Apps Script
- Nova permissão `drive.file` (só arquivos criados pelo próprio script) e serviço avançado Drive API. Rode `setup()` de novo e aceite a permissão.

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
