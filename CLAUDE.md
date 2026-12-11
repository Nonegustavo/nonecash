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

## Servidor (Supabase)

- A tabela é `cash_records`, com a função `push_cash_records`. Chaves secretas ficam só nos segredos das funções.
- SQL novo é um arquivo em `supabase/migrations`, que pode rodar de novo sem estragar, com teste em `supabase/records.test.ts` (pglite) e o passo no README. Aplicar e publicar função são feitos à mão, com o OK do dono.
- O conector do Claude (`supabase/functions/nonecash-mcp`) roda com o token do usuário; as regras restritivas do banco limitam o que um token de outro app pode fazer.

## Android

- `applicationId` `io.github.nonegustavo.nonecash` e esquema `nonecash://`; plugins próprios em `android/app/src/main/java/io/github/nonegustavo/nonecash/`.
- **`native-level.json`:** um teste falha quando os fontes nativos mudam sem esse arquivo ser atualizado. Se o código web passou a depender do nativo novo, subir `level`; senão, só `node scripts/native-hash.mjs --write`.
