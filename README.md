# NoneCash

App pessoal de finanças: lançar gastos em segundos, ver o mês por categoria e as faturas dos cartões, no celular (Android) e no computador. É irmão do [NoneFit](https://github.com/Nonegustavo/fitness) e usa o mesmo projeto do Supabase e a mesma conta, com uma tabela só dele.

Substitui o app antigo de finanças: o backup dele entra pelo app em **Ajustes → Importar backup antigo**.

## Rodar no computador

Precisa do Node 24 ou mais novo.

```bash
npm install
npm run dev
```

O app abre em http://localhost:5173.

- `npm test`: testes da lógica, da sincronização, do SQL do Supabase e do conector do Claude
- `npm run typecheck` e `npm run lint`: tipos e regras dos hooks
- `npm run build:pages`: gera o site em `dist/`
- `npm run build:android`: gera a versão do app Android e copia para `android/`

## Sincronização (Supabase)

O NoneCash usa o projeto do Supabase do NoneFit, com a mesma conta. Os dados ficam na tabela `cash_records`, separada da do NoneFit.

1. No Supabase, abra **SQL Editor**, cole o conteúdo de [`supabase/migrations/20261211000000_cash_records.sql`](supabase/migrations/20261211000000_cash_records.sql) e rode. Ele cria a tabela, as regras (cada usuário só vê os próprios registros) e a função de envio. Pode ser rodado de novo sem estragar nada.
2. Crie o arquivo `.env.local` na raiz (modelo em [`.env.example`](.env.example)) com a URL do projeto e a **publishable key**, as mesmas do NoneFit:

   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

3. Abra **Ajustes** e entre com a mesma conta do NoneFit.

A publishable key pode ficar dentro do app: quem protege os dados é o login e as regras do banco.

## Site (GitHub Pages)

Cada push na `main` publica o site em https://nonegustavo.github.io/nonecash/ e a versão que o app Android baixa sozinho ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)). Para ligar:

1. Com o repositório público, em **Settings → Pages**, escolha **GitHub Actions** como origem.
2. Em **Settings → Secrets and variables → Actions → Variables**, crie `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` com os mesmos valores do `.env.local`.

## App Android

O app é o mesmo código web dentro do Capacitor (`android/`), com um widget que mostra o gasto do mês e um atalho para lançar gasto.

1. `npm run build:android`
2. Abra `android/` no Android Studio, ou rode `./gradlew assembleDebug` em `android/` com o Java do Android Studio.
3. Instale o APK pelo cabo (`adb install -r app/build/outputs/apk/debug/app-debug.apk`).

Depois disso, mudanças só no código web chegam ao celular sozinhas pelo site. Mudança no código nativo, no manifesto ou numa dependência `@capacitor/*` precisa de um APK novo.

Se a economia de bateria do celular segurar os lembretes (eles chegam horas depois), **Ajustes > Lembretes** mostra o botão **Liberar**; no Xiaomi, mostra também o atalho para ligar o Início automático e deixar a Economia de bateria em Sem restrições.

## Conector do Claude

O Claude lê o resumo do mês e os registros, e lança gastos, pela função [`supabase/functions/nonecash-mcp`](supabase/functions/nonecash-mcp/mcp.ts). Ela entra com o OAuth do próprio Supabase e usa o token do usuário: as regras do banco deixam o Claude ler tudo e só acrescentar gastos, sem mudar nem apagar nada.

1. Aplique o SQL da sincronização (passo 1 acima).
2. Publique a função (o id do projeto é o `xxxx` de `https://xxxx.supabase.co`):

   ```bash
   npx supabase login
   npx supabase functions deploy nonecash-mcp --remote=xxxx --no-verify-jwt --use-api
   ```

3. No Claude, em **Configurações → Conectores → Adicionar conector personalizado**, use `https://xxxx.supabase.co/functions/v1/nonecash-mcp`.

O OAuth server do Supabase já foi ligado para o conector do NoneFit, e a tela de autorização é a do NoneFit (o projeto tem um endereço só para ela): ao conectar, a aprovação abre no NoneFit.
