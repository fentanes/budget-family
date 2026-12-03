# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [0.7.0] - 2026-12-03

### Adicionado
- Só quem lançou pode editar ou excluir (o servidor bloqueia). Importados do Splitwise/extrato e lançamentos de recorrências pertencem a quem pagou. Lançamentos da outra pessoa abrem só para ver, com 🔒.
- Configurações do grupo: nome, ícone, moeda padrão, divisão padrão (ex.: 60/40) e arquivar. Despesas novas dentro do grupo já vêm com a moeda e a divisão dele. Grupos arquivados saem da lista ("Mostrar arquivados").
- Histórico de alterações em cada despesa e acerto: quem criou, quem mudou o quê (antes → depois) e quando. Fica na aba "Historico" da planilha, criada sozinha.
- "Desfazer" depois de excluir, e Lixeira (Conta → Ferramentas) com o que foi excluído nos últimos 30 dias.
- Lançar sem internet: despesas e acertos novos ficam guardados no aparelho e são enviados quando a conexão volta, sem duplicar.

### Corrigido
- Tela "Excluir grupo" traduzida para o inglês.

## [0.6.2] - 2026-12-03

### Mudado
- Aba Grupos: lista vertical só com os nomes dos grupos, com filtros Todos · Maior valor · Você deve · Te devem. Saiu a faixa horizontal de grupos e o botão "Importar extrato" da aba.
- Dentro de um grupo: "‹ Grupos" para voltar, e o botão "Importar extrato" lança as despesas do extrato direto naquele grupo.
- "Ver todas as despesas" no fim da lista de grupos; tocar de novo na aba Grupos volta para a lista.

### Corrigido
- Atividade: sem a letra (Y / F) sobre o ícone.
- Recorrentes: ícone quebrado quando não há nenhuma recorrência.
- Tela de Recorrentes e os campos "Quem paga" / "Divisão" traduzidos para o inglês.

## [0.6.1] - 2026-12-03

### Corrigido
- App travava em branco ao abrir quando a última aba usada era Conta (a tela era desenhada antes do módulo terminar de carregar).
- Avisos: o Apps Script não aceita literais BigInt (0n); trocados por BigInt(0).

## [0.6.0] - 2026-12-03

### Adicionado
- Menu de abas embaixo, como no Splitwise: Amigos · Grupos · Atividade · Conta, com o botão "Adicionar despesa" sempre à mão.
- Aba Amigos (saldo com a outra pessoa), aba Atividade (quem lançou o quê, com as novidades marcadas e o número no ícone) e aba Conta (perfil, ferramentas, preferências, ajuda).
- Versão em inglês: Conta → Preferências → Idioma (Português / English). Valores e datas no formato de cada idioma.
- Aparência: automática, clara ou escura.
- Editar o próprio nome no app (Conta → Editar). Fica na aba Config da planilha.
- Avisos no iPhone (Web Push) quando a outra pessoa adiciona ou muda uma despesa, registra um acerto ou importa um extrato. Conta → Notificações. Tocar no aviso abre a Atividade.
- Puxar a tela para baixo atualiza os dados.
- Central de ajuda com tutorial passo a passo (14 tópicos) e Fale conosco com e-mail.
- Importar do Splitwise (Conta → Ferramentas): lê os CSVs exportados de cada grupo, com partes exatas, acertos, grupos e as categorias do Splitwise. Não duplica se importar de novo.
- Publicação automática do servidor pelo GitHub Actions (`apps-script.yml`), usando as credenciais do clasp nos Secrets do repositório. Veja SETUP.md, passo 9.
- Mês de referência (coluna mes_ref): grupos do Splitwise com mês no nome ("Casa Abril 2025") aparecem naquele mês, mesmo que a data seja outra.

### Corrigido
- Sair (logout) agora encerra a sessão no servidor.
- Avisos (toasts) não bloqueiam mais toques nos botões por baixo.

## [0.5.2] - 2026-12-02

### Adicionado
- Editar grupo (renomeia em todas as despesas dele) e excluir grupo. Se o grupo tem despesas, você escolhe: manter as despesas no saldo, só sem grupo, ou apagar junto.

### Mudado
- "Cancelar" e "Fechar" das telas viraram botão laranja tijolo.
- Todo botão de excluir é vermelho.

## [0.5.1] - 2026-12-02

### Corrigido
- Navegação entre meses: faixa fixa no topo da lista com todos os meses que têm lançamentos (Dez · Nov · Out…). Tocar num mês pula para ele, e o mês visível fica destacado ao rolar.
- Grupos sempre visíveis na tela principal (Todos · grupos · ＋ Novo grupo). Dá para criar um grupo pelo nome antes de lançar despesas nele, e excluir um grupo que ainda está vazio. Dentro de um grupo, o + já lança a despesa nele.

## [0.5.0] - 2026-12-02

### Mudado
- Tela principal virou uma lista contínua: os meses aparecem um embaixo do outro (com total e "sua parte"), e os anteriores carregam ao rolar. As setas de mês saíram.
- Nova despesa em modo rápido: valor, descrição e quem pagou. Categoria é sugerida pelo nome (histórico do casal + regras) e a data é hoje; divisão, data, grupo, nota e recorrência ficam em "Mais opções". A câmera do recibo foi para o topo do formulário.
- Ícone de recorrência em traço (Tabler "repeat") no lugar do emoji; sem contorno azul no "Cancelar".

### Adicionado
- Busca em todas as despesas (nome, categoria, nota, grupo ou valor), sem ligar para acentos.
- Grupos (ex.: "Férias Rio"): campo em "Mais opções"; filtro no topo da lista com o gasto total e quem deve dentro do grupo. O saldo geral continua um só.
- Gráfico por categoria de cada mês (total do casal ou sua parte), comparando com o mês anterior.
- Novidades: aviso do que a outra pessoa (ou uma recorrência) lançou desde a sua última visita.
- Nota em cada despesa.

### Planilha
- Colunas novas `nota`, `grupo` e `atualizado_por` em Despesas e `atualizado_por` em Acertos. Rode `setup()` de novo.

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
