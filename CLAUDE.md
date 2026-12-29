# NoneCash: guia para quem mexe no código

App pessoal de finanças de um usuário só, em português do Brasil, irmão do NoneFit (mesmo jeito de montar, mesmo projeto do Supabase, tabela própria). O [README.md](README.md) explica a instalação.

## Comandos

- `npm run typecheck`, `npm run lint` e `npm test`: rodar os três antes de qualquer commit.
- `npm run build:android`: gera a versão do app Android e copia para `android/`.

## Publicar

- Cada push na `main` publica o site e a versão que o app Android baixa sozinho. Nada vai para a `main`, para o Supabase (SQL, funções) ou para o celular sem o dono pedir.
- Mensagens de commit em português: uma frase dizendo o que mudou para quem usa.
- O repositório é público: nenhum dado financeiro real em teste, exemplo ou commit. Testes usam dados inventados.

## Dados

- **Local-first.** Tudo é gravado no IndexedDB (Dexie, `src/db`) e sincronizado depois. Gravar sempre por `save`, `patch`, `mutate`, `remove` e `restore` de `src/db/repo.ts`. Apagar é lógico (`deleted: 1`).
- **Dinheiro em centavos inteiros** (`Cents`), nunca em reais com vírgula flutuante. Mostrar com `formatMoney` (`src/lib/money.ts`).
- **Parcelas:** uma linha por parcela, ids `${grupo}:${n}`, cada uma com a sua fatura (`invoiceMonth`). Compra no crédito conta no mês em que a fatura é paga (`monthCounted`).
- **Tabela sincronizada nova:** entra em `SYNCED_TABLES` e ganha uma versão nova do Dexie em `src/db/schema.ts`. O esquema só ganha coisas.

## Visual

- Identidade "Folhas 2" da família None: grafite escuro ou papel claro, à escolha em Ajustes > Aparência (Claro, Escuro ou Sistema; `settings.theme`), destaque amarelo `#E9D24C` com texto escuro (`--on-accent`) sobre ele, Inter no texto, IBM Plex Sans nos títulos e IBM Plex Mono nos números e no dinheiro (`font-mono`), todas servidas pelo próprio app (`@fontsource`). Os blocos abrem com `BlockLabel` (o ponto amarelo e o nome em maiúsculas).
- **Temas:** o escuro fica em `:root` de `src/index.css` e o claro só troca os valores em `:root[data-theme='light']` (no claro o amarelo preenche como `#dcc036` e, como texto ou ícone, é `--accent-ink` `#756405`). `src/lib/theme.ts` põe `data-theme` no `<html>`, guarda a escolha em `localStorage` (`nonecash:theme`) para o script do `index.html` acertar o tema antes de desenhar, e no Android troca os ícones das barras do sistema. Nada de cor fixa nos componentes: usar os tokens (`accent-mark` para marcas pequenas como o ponto do `BlockLabel`, `accent-soft` para o fundo da opção escolhida, `on-critical`, `shade`, `scrim`, `--series-*` nos gráficos).
- A tela inicial é um painel de blocos que o dono monta (`features/home`): a lógica do arranjo fica em `dashboard.ts` (com teste), o que cada bloco mostra em `blocks.tsx` e a grade com o modo de edição em `Board.tsx`. O arranjo fica nos ajustes (`settings.dashboard`) e sincroniza com eles; um bloco que só uma versão mais nova conhece continua guardado.
- No computador (`lg`): menu estreito à esquerda (`Layout.tsx`); com o mouse na prancheta do topo a tela escurece e os outros apps da família abrem ao lado (`components/AppSwitcher.tsx`). O ícone é a prancheta da família (`components/AppIcon.tsx`, `public/`, e no Android o ícone adaptativo em `res/drawable*/ic_launcher_*.xml` com os PNGs em `res/mipmap-*`).

## Telas

- **O que rola.** No celular só o conteúdo rola, entre as barras (`data-scroller`, `src/lib/scroll.ts`), e a página em si nunca faz bounce: nada de barra `fixed` por cima do conteúdo, nem de `window.scrollTo`/`scrollY` (usar `scrollScreen`, `scrollTop` e `screenScroller`). No computador quem rola é a página.
- **Voltar do Android** (`src/lib/back.ts`): fecha o que está aberto (`role="dialog"` ou `data-closes-on-back`, pelo Esc), senão segue o `back` da `Page`, senão vai para a primeira tela, e dela sai do app. No app Android a navegação sempre troca o endereço (não empilha histórico).
- **Largura no computador.** O app ocupa a janela toda, sem largura máxima. Tela de cartões (Painel, Contas, Investimentos) pede `wide="full"` à `Page` e ganha colunas em vez de cartões esticados: `Columns` com `cols` (a terceira em `3xl`, a quarta em `5xl`; o `Stack` com `split` passa a ocupar duas) e seis na grade do Painel em `4xl`. Gastos e Cartões pedem `wide="columns"`: coluna do meio até `xl` e, dali em diante, a largura toda em colunas (em Gastos, o mês e os totais à esquerda e os dias ao lado, com `split="both"`; em Cartões, um cartão por coluna). Tela de ajustar ou de lista curta (Para confirmar, Ajustes) fica na coluna do meio. No celular nada muda.

## Servidor (Supabase)

- A tabela é `cash_records`, com a função `push_cash_records`. Chaves secretas ficam só nos segredos das funções.
- SQL novo é um arquivo em `supabase/migrations`, que pode rodar de novo sem estragar, com teste em `supabase/records.test.ts` (pglite) e o passo no README. Aplicar e publicar função são feitos à mão, com o OK do dono.
- O conector do Claude (`supabase/functions/nonecash-mcp`) roda com o token do usuário; as regras restritivas do banco limitam o que um token de outro app pode fazer.

## Android

- `applicationId` `io.github.nonegustavo.nonecash` e esquema `nonecash://`; plugins próprios em `android/app/src/main/java/io/github/nonegustavo/nonecash/`.
- **`native-level.json`:** um teste falha quando os fontes nativos mudam sem esse arquivo ser atualizado. Se o código web passou a depender do nativo novo, subir `level`; senão, só `node scripts/native-hash.mjs --write`.
