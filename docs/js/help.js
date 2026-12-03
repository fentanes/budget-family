// Central de ajuda: tutorial de uso do app, em português e inglês.
import { lang } from './i18n.js';

const PT = [
  ['📲', 'Instale no iPhone', [
    'Abra o link do app no <strong>Safari</strong>.',
    'Toque em <strong>Compartilhar</strong> (quadrado com a seta) → <strong>Adicionar à Tela de Início</strong>.',
    'Abra pelo ícone novo e entre com a sua conta Google. Só os 2 e-mails de vocês têm acesso.'
  ]],
  ['🧭', 'Conheça as abas', [
    '<strong>Amigos:</strong> quanto um deve ao outro, no total.',
    '<strong>Grupos:</strong> todas as despesas, mês a mês, com os grupos (viagens, mudança…) no topo.',
    '<strong>Atividade:</strong> o que cada um lançou ou mudou. O número no ícone mostra as novidades.',
    '<strong>Conta:</strong> seu perfil, ferramentas, preferências e esta ajuda.'
  ]],
  ['➕', 'Lance uma despesa', [
    'Toque em <strong>Adicionar despesa</strong> (botão laranja, em qualquer aba).',
    'Digite o valor e a descrição (ex.: Costco). A categoria é sugerida sozinha.',
    'Escolha quem pagou: <strong>Você pagou</strong> ou o nome da outra pessoa.',
    'Toque em <strong>Salvar</strong>. Por padrão a conta é dividida igual.'
  ]],
  ['➗', 'Divida diferente', [
    'Na despesa, toque em <strong>Mais opções</strong>.',
    'Em divisão, escolha <strong>%</strong> (ex.: 60/40) ou <strong>Exato</strong> (valor de cada um).',
    'Para uma despesa só sua, coloque o valor inteiro na sua parte.'
  ]],
  ['📷', 'Leia o recibo pela câmera', [
    'Na nova despesa, toque no ícone da <strong>câmera</strong> no topo.',
    'Fotografe o recibo reto e bem iluminado: o app preenche valor, data e loja.',
    'Confira os campos antes de salvar.'
  ]],
  ['🔁', 'Despesas recorrentes', [
    'Aluguel, internet, parcelas: na nova despesa, abra <strong>Mais opções</strong> → <strong>Despesa recorrente?</strong>',
    'Escolha a frequência e, se quiser, o número de parcelas.',
    'O app lança sozinho na data certa. Veja e edite em <strong>Conta → Despesas recorrentes</strong>.'
  ]],
  ['💸', 'Acerte as contas', [
    'Na aba <strong>Amigos</strong> (ou no cartão de saldo), toque em <strong>Acertar contas</strong>.',
    'O valor que zera o saldo já vem preenchido. Ajuste se pagou só uma parte.',
    'Salve: o acerto aparece na lista e o saldo é atualizado.'
  ]],
  ['🗂️', 'Use grupos', [
    'Na aba <strong>Grupos</strong>, toque em <strong>＋ Novo grupo</strong> (ex.: Férias Rio).',
    'Ao lançar, escolha o grupo em <strong>Mais opções</strong>.',
    'Toque no grupo para ver quanto ele custou e quem deve a quem só nele.'
  ]],
  ['📊', 'Veja gastos por categoria', [
    'Na aba <strong>Grupos</strong>, ao lado de cada mês, toque em <strong>Categorias</strong>.',
    'Compare com o mês anterior e alterne entre o total e a sua parte.'
  ]],
  ['🔎', 'Busque', [
    'Toque na <strong>lupa</strong> na aba Grupos e digite: nome da loja, categoria, nota ou valor (ex.: 54,90).'
  ]],
  ['🔄', 'Atualize', [
    '<strong>Puxe a tela para baixo</strong> em qualquer aba para buscar o que a outra pessoa lançou.',
    'O app também atualiza sozinho quando você volta para ele.'
  ]],
  ['📄', 'Importe extratos e o Splitwise', [
    '<strong>Extrato do cartão:</strong> Conta → Importar extrato. Escolha o CSV do banco e marque Dividir, Só meu ou Ignorar.',
    '<strong>Splitwise:</strong> Conta → Importar do Splitwise. Escolha os CSVs exportados de cada grupo. Nada é duplicado se importar de novo.'
  ]],
  ['🔔', 'Receba avisos no iPhone', [
    'Com o app aberto pelo ícone da Tela de Início, vá em <strong>Conta → Notificações → Ligar avisos</strong> e permita.',
    'Você recebe um aviso quando a outra pessoa lançar ou mudar uma despesa ou registrar um acerto.',
    'Tocar no aviso abre a aba <strong>Atividade</strong>.'
  ]],
  ['⚙️', 'Preferências', [
    '<strong>Perfil:</strong> em Conta, toque em <strong>Editar</strong> para mudar o seu nome no app.',
    '<strong>Aparência:</strong> automática, clara ou escura.',
    '<strong>Idioma:</strong> português ou inglês. Cada um escolhe no próprio iPhone.'
  ]]
];

const EN = [
  ['📲', 'Install on iPhone', [
    'Open the app link in <strong>Safari</strong>.',
    'Tap <strong>Share</strong> (square with arrow) → <strong>Add to Home Screen</strong>.',
    'Open it from the new icon and sign in with your Google account. Only your 2 emails have access.'
  ]],
  ['🧭', 'Get to know the tabs', [
    '<strong>Friends:</strong> how much one owes the other, overall.',
    '<strong>Groups:</strong> all expenses, month by month, with groups (trips, moving…) at the top.',
    '<strong>Activity:</strong> what each of you added or changed. The number on the icon shows what is new.',
    '<strong>Account:</strong> your profile, tools, preferences and this help.'
  ]],
  ['➕', 'Add an expense', [
    'Tap <strong>Add expense</strong> (orange button, on any tab).',
    'Type the amount and a description (e.g. Costco). The category is suggested for you.',
    'Choose who paid: <strong>You paid</strong> or the other person’s name.',
    'Tap <strong>Save</strong>. By default the bill is split equally.'
  ]],
  ['➗', 'Split it differently', [
    'In the expense, tap <strong>More options</strong>.',
    'Under split, choose <strong>%</strong> (e.g. 60/40) or <strong>Exact</strong> (each person’s amount).',
    'For an expense that is only yours, put the whole amount in your share.'
  ]],
  ['📷', 'Read a receipt with the camera', [
    'In a new expense, tap the <strong>camera</strong> icon at the top.',
    'Photograph the receipt straight and well lit: the app fills in amount, date and store.',
    'Check the fields before saving.'
  ]],
  ['🔁', 'Recurring expenses', [
    'Rent, internet, instalments: in a new expense, open <strong>More options</strong> → <strong>Recurring expense?</strong>',
    'Pick the frequency and, if you like, the number of instalments.',
    'The app logs it on the right date. See and edit them in <strong>Account → Recurring expenses</strong>.'
  ]],
  ['💸', 'Settle up', [
    'On the <strong>Friends</strong> tab (or the balance card), tap <strong>Settle up</strong>.',
    'The amount that clears the balance is filled in. Adjust it if you paid only part.',
    'Save: the payment shows in the list and the balance updates.'
  ]],
  ['🗂️', 'Use groups', [
    'On the <strong>Groups</strong> tab, tap <strong>＋ New group</strong> (e.g. Rio trip).',
    'When adding an expense, pick the group under <strong>More options</strong>.',
    'Tap a group to see what it cost and who owes whom just in it.'
  ]],
  ['📊', 'Spending by category', [
    'On the <strong>Groups</strong> tab, next to each month, tap <strong>Categories</strong>.',
    'Compare with the previous month and switch between the total and your share.'
  ]],
  ['🔎', 'Search', [
    'Tap the <strong>magnifier</strong> on the Groups tab and type a store, category, note or amount (e.g. 54.90).'
  ]],
  ['🔄', 'Refresh', [
    '<strong>Pull the screen down</strong> on any tab to fetch what the other person logged.',
    'The app also refreshes by itself when you come back to it.'
  ]],
  ['📄', 'Import statements and Splitwise', [
    '<strong>Card statement:</strong> Account → Import statement. Choose the bank CSV and mark Split, Only mine or Ignore.',
    '<strong>Splitwise:</strong> Account → Import from Splitwise. Choose the CSVs exported from each group. Importing again never duplicates.'
  ]],
  ['🔔', 'Get iPhone notifications', [
    'With the app opened from the Home Screen icon, go to <strong>Account → Notifications → Turn on notifications</strong> and allow.',
    'You get a notification when the other person adds or changes an expense or records a payment.',
    'Tapping the notification opens the <strong>Activity</strong> tab.'
  ]],
  ['⚙️', 'Preferences', [
    '<strong>Profile:</strong> in Account, tap <strong>Edit</strong> to change your name in the app.',
    '<strong>Appearance:</strong> automatic, light or dark.',
    '<strong>Language:</strong> Portuguese or English. Each of you chooses on your own iPhone.'
  ]]
];

export function helpHtml() {
  const list = lang === 'en' ? EN : PT;
  return `<div class="help">${list.map(([icon, title, steps], i) => `
    <details class="help-item" ${i === 2 ? 'open' : ''}>
      <summary><span class="help-ic">${icon}</span><span class="help-title">${title}</span><span class="help-n">${i + 1}/${list.length}</span></summary>
      <ol class="help-steps">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
    </details>`).join('')}</div>`;
}
