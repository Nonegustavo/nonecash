// The NoneCash connector's side of MCP: Streamable HTTP with plain JSON answers and no sessions, behind
// OAuth (Supabase Auth's OAuth 2.1 server, the same project as NoneFit). The Supabase calls come in as
// `Backend`, so the tests run all of this without Deno or the network. Claude reads the month's summary
// and the records as the app keeps them, adds expenses and marks bills paid, as new records only: the database's rules
// (supabase/migrations/20261211000000_cash_records.sql) let its token do nothing else.
import { dayIn, dayText, isDayKey, shiftDay } from './dates.ts'
import {
  invoiceMonth,
  isMonthKey,
  monthLabel,
  monthSummary,
  money,
  shiftMonth,
  splitInstallments,
  type ExpenseData,
  type Row,
} from './finance.ts'

/** The newest MCP version first; an `initialize` asking for another one gets the first. */
export const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

/** What Claude asks Supabase Auth for. Scopes don't limit the database (the RLS does): one it accepts. */
export const SCOPE = 'email'

export interface McpConfig {
  /** The connector's address, as added in Claude: https://<ref>.supabase.co/functions/v1/nonecash-mcp */
  resource: string
  /** Supabase Auth's issuer: https://<ref>.supabase.co/auth/v1 */
  authorizationServer: string
}

export const configFor = (supabaseUrl: string): McpConfig => {
  const base = supabaseUrl.replace(/\/+$/, '')
  return { resource: `${base}/functions/v1/nonecash-mcp`, authorizationServer: `${base}/auth/v1` }
}

/** Records of one collection, not deleted. */
export interface RecordQuery {
  collection: string
  /** A day field of the row to keep `from`–`to` on, and to order by (then by id). */
  dayField?: string
  from?: string
  to?: string
  /** Expenses that count in this month: bought in it, or paid in its invoice. */
  month?: string
  id?: string
  offset: number
  limit: number
}

export interface NewRecord {
  collection: 'expenses' | 'billPayments'
  id: string
  data: Record<string, unknown>
}

/** The project's API, called with the user's own token. */
export interface Backend {
  /** The user the token belongs to; undefined when Supabase Auth refuses it. Throws when Auth can't be reached. */
  user(token: string): Promise<{ id: string } | undefined>
  records(token: string, query: RecordQuery): Promise<Row[]>
  /** Adds the records as new ones, all or none; false when their ids are there already (the same call twice). */
  add(token: string, records: NewRecord[], updatedAt: number): Promise<boolean>
}

/** The database refused a write by its rules: the connector's SQL isn't applied yet. */
export class RefusedWrite extends Error {}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'www-authenticate, mcp-session-id',
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', ...headers } })

const metadataUrl = (config: McpConfig) => `${config.resource}/.well-known/oauth-protected-resource`

/** RFC 9728: where Claude learns which authorization server signs it in. */
export const protectedResource = (config: McpConfig) => ({
  resource: config.resource,
  authorization_servers: [config.authorizationServer],
  scopes_supported: [SCOPE],
  bearer_methods_supported: ['header'],
  resource_name: 'NoneCash',
})

function unauthorized(config: McpConfig, invalid: boolean): Response {
  const challenge = [
    ...(invalid ? ['error="invalid_token"', 'error_description="O acesso venceu ou foi revogado."'] : []),
    `resource_metadata="${metadataUrl(config)}"`,
    `scope="${SCOPE}"`,
  ]
  return json(
    { error: invalid ? 'invalid_token' : 'unauthorized', error_description: 'Entre com a sua conta do NoneCash.' },
    401,
    { 'WWW-Authenticate': `Bearer ${challenge.join(', ')}` },
  )
}

const bearer = (req: Request): string | undefined => /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get('Authorization') ?? '')?.[1]

interface ToolResult {
  content: { type: 'text'; text: string }[]
  isError?: boolean
}

const toolError = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true })
const toolText = (...texts: string[]): ToolResult => ({ content: texts.map((text) => ({ type: 'text' as const, text })) })

const RETRY = 'Não foi possível ler os dados no servidor do app. Tente de novo em instantes.'

/** Reads a whole collection (the small ones: categories, cards). */
async function all(token: string, backend: Backend, collection: string): Promise<Row[]> {
  const rows: Row[] = []
  for (let offset = 0; ; offset += 500) {
    const page = await backend.records(token, { collection, offset, limit: 500 })
    rows.push(...page)
    if (page.length < 500) return rows
  }
}

// --- The month's summary ---------------------------------------------------------------------------

const MONTH_PATTERN = '^\\d{4}-(0[1-9]|1[0-2])$'
const DAY_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$'

export const SUMMARY_TOOL = {
  name: 'resumo_financeiro',
  title: 'Resumo financeiro',
  description:
    'O resumo dos gastos de um mês no app NoneCash: o total, a comparação com o mês anterior, os gastos por categoria contra o limite de cada uma, as faturas dos cartões pagas no mês, os maiores gastos e quantos esperam confirmação. Compra no crédito conta no mês em que a fatura é paga; o resto, no dia da compra. Os valores são em reais.',
  inputSchema: {
    type: 'object',
    properties: {
      mes: { type: 'string', pattern: MONTH_PATTERN, description: 'O mês, AAAA-MM. Sem ele, o mês atual no horário de Brasília.' },
    },
    additionalProperties: false,
  },
  annotations: { title: 'Resumo financeiro', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}

export async function readSummary(args: unknown, token: string, backend: Backend, now: Date): Promise<ToolResult> {
  const input = (args ?? {}) as Record<string, unknown>
  const month = input.mes ?? dayIn(now).slice(0, 7)
  if (typeof month !== 'string' || !isMonthKey(month)) return toolError('O mês vai no formato AAAA-MM, como 2026-12.')
  try {
    const expenses: Row[] = []
    for (const m of [shiftMonth(month, -1), month]) {
      for (let offset = 0; ; offset += 1000) {
        const page = await backend.records(token, { collection: 'expenses', month: m, offset, limit: 1000 })
        expenses.push(...page)
        if (page.length < 1000) break
      }
    }
    const [categories, cards, pending] = await Promise.all(['categories', 'cards', 'pending'].map((c) => all(token, backend, c)))
    const unique = [...new Map(expenses.map((row) => [row.id, row as Row<ExpenseData>])).values()]
    return toolText(monthSummary({ month, expenses: unique, categories, cards, pending }))
  } catch (error) {
    console.error('nonecash-mcp: summary failed', error instanceof Error ? error.message : error)
    return toolError(RETRY)
  }
}

// --- Reading the records ---------------------------------------------------------------------------

interface TableGuide {
  label: string
  /** The row's day field, for de/ate. */
  day?: string
  text: string
}

const MONEY = 'Valores em centavos inteiros (4590 = R$ 45,90).'

export const GUIDE: Record<string, TableGuide> = {
  expenses: {
    label: 'gastos',
    day: 'date',
    text: `Um gasto por linha: date (dia da compra), amountCents, description, categoryId (id em categories), method (pix, debit, credit, cash, boleto), cardId (id em cards, no crédito), invoiceMonth (AAAA-MM: o mês em que a fatura que paga esta linha é paga), installment {n, total, groupId} (uma linha por parcela, todas com o dia da compra), source (manual, notification, statement, claude, import). ${MONEY}`,
  },
  pending: { label: 'gastos esperando confirmação', day: 'date', text: `Gastos que chegaram e esperam o usuário confirmar no app: date, amountCents, description, method, cardId, source, raw (o texto de onde vieram). ${MONEY}` },
  categories: { label: 'categorias', text: `name, emoji, monthlyLimitCents (limite do mês), order. ${MONEY}` },
  cards: { label: 'cartões', text: 'name, bankId (id em banks), closingDay (dia em que a fatura fecha: compra depois dele vai para a próxima), paymentDay (dia do pagamento), color.' },
  banks: { label: 'bancos', text: 'name, color, conglomerate (bancos do mesmo grupo dividem o limite do FGC).' },
  rules: { label: 'regras de categoria', text: 'pattern (texto em minúsculas, sem acento, procurado na descrição), categoryId.' },
  bills: {
    label: 'contas recorrentes',
    text: `name, amountCents, categoryId, method, cardId, recurrence ({freq: monthly, interval, dayOfMonth} ou {freq: weekly, interval}), businessDay (vence no N-ésimo dia útil, no lugar de dayOfMonth), estimated (o valor muda todo mês), autoDebit (débito automático: o app marca paga sozinho), start, end (último dia), count (quantas vezes, no máximo). ${MONEY}`,
  },
  billPayments: { label: 'contas pagas', text: `Uma conta paga num mês (id billId:AAAA-MM): billId, month, paidOn, amountCents. Cada uma vira também um gasto, de id bill:billId:AAAA-MM. ${MONEY}` },
  incomes: { label: 'entradas', day: 'date', text: `date, amountCents, description. ${MONEY}` },
  products: {
    label: 'investimentos',
    text: 'bankId, name, cdiRate (% do CDI), cdiRateAbove (% do CDI acima de maxInvestmentCents), maxInvestmentCents, maturityDate (vencimento, AAAA-MM-DD), maturityMonths, dailyLiquidity, acceptsContributions.',
  },
  productBalances: { label: 'saldos dos investimentos', day: 'date', text: `Um saldo por produto e dia (id productId:AAAA-MM-DD): productId, date, balanceCents. O saldo atual de um produto é o do dia mais recente. ${MONEY}` },
  statements: { label: 'faturas fechadas', text: `A fatura de um cartão como o banco fechou, para conferir com os gastos (id cardId:AAAA-MM): cardId, month, totalCents. ${MONEY}` },
  goals: { label: 'metas', text: `name, targetCents, by (o dia em que deve chegar lá, AAAA-MM-DD), productIds (investimentos que contam para a meta), savedCents (guardado fora deles). ${MONEY}` },
  settings: {
    label: 'ajustes',
    text: 'Um registro só: cdiAnnual (CDI ao ano, em %), paydays (os pagamentos do salário no mês: id, amountCents, rule ({kind: day, day} ou {kind: businessDay, n}), previousBusinessDay (no dia do mês que não é dia útil, cai no dia útil anterior)), hoursPerWeek, fgcLimitCents, defaultCardId. Sem paydays, os antigos netSalaryCents e payday valem como um pagamento só.',
  },
}

export const TABLES = Object.keys(GUIDE)

/** The most text one answer brings. */
export const PAGE_CHARS = 50_000
const CHUNK = 200

export const READ_TOOL = {
  name: 'ler_registros',
  title: 'Ler registros',
  description: `Lê os registros do app NoneCash como ele os guarda, de uma tabela e de um período, para o que o resumo não traz. A primeira resposta de cada tabela traz o guia dela. Respostas longas vêm em partes. As tabelas: ${TABLES.map((t) => `${t} (${GUIDE[t].label})`).join(', ')}.`,
  inputSchema: {
    type: 'object',
    properties: {
      tabela: { type: 'string', enum: TABLES },
      de: { type: 'string', pattern: DAY_PATTERN, description: 'O primeiro dia, AAAA-MM-DD, nas tabelas com dia. Sem de e ate, os últimos 60 dias.' },
      ate: { type: 'string', pattern: DAY_PATTERN, description: 'O último dia, AAAA-MM-DD.' },
      pular: { type: 'integer', minimum: 0, default: 0, description: 'Quantos registros pular, para continuar de onde a resposta anterior parou.' },
    },
    required: ['tabela'],
    additionalProperties: false,
  },
  annotations: { title: 'Ler registros', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}

export async function readRecords(args: unknown, token: string, backend: Backend, now: Date): Promise<ToolResult> {
  const input = (args ?? {}) as Record<string, unknown>
  const table = input.tabela
  if (typeof table !== 'string' || !Object.prototype.hasOwnProperty.call(GUIDE, table)) return toolError(`A tabela é uma destas: ${TABLES.join(', ')}.`)
  const guide = GUIDE[table]
  const skip = input.pular ?? 0
  if (typeof skip !== 'number' || !Number.isInteger(skip) || skip < 0) return toolError('pular é um número inteiro, de 0 para cima.')
  for (const value of [input.de, input.ate]) {
    if (value !== undefined && (typeof value !== 'string' || !isDayKey(value))) return toolError('As datas vão no formato AAAA-MM-DD, como 2026-12-08.')
  }
  let from = input.de as string | undefined
  let to = input.ate as string | undefined
  if (from && to && from > to) return toolError(`O período começa (${dayText(from)}) depois de acabar (${dayText(to)}).`)
  if (guide.day && !from && !to) {
    to = dayIn(now)
    from = shiftDay(to, -59)
  }

  const lines: string[] = []
  let size = 0
  let full = false
  try {
    for (let offset = skip; !full; offset += CHUNK) {
      const page = await backend.records(token, {
        collection: table,
        ...(guide.day && { dayField: guide.day, from, to }),
        offset,
        limit: CHUNK,
      })
      for (const row of page) {
        const line = JSON.stringify({ id: row.id, ...row.data })
        if (lines.length > 0 && size + line.length > PAGE_CHARS) {
          full = true
          break
        }
        lines.push(line)
        size += line.length + 1
      }
      if (page.length < CHUNK) break
    }
  } catch (error) {
    console.error('nonecash-mcp: records read failed', error instanceof Error ? error.message : error)
    return toolError(RETRY)
  }

  const period = guide.day ? (from && to ? `, de ${dayText(from)} a ${dayText(to)}` : from ? `, de ${dayText(from)} em diante` : to ? `, até ${dayText(to)}` : '') : ''
  const found = lines.length === 0 ? (skip > 0 ? 'nada depois desses' : 'nenhum registro') : `registros ${skip + 1} a ${skip + lines.length}`
  const lead = [`${table} (${guide.label})${period}: ${found}.`]
  if (full) {
    const next = [`tabela=${table}`, ...(from ? [`de=${from}`] : []), ...(to ? [`ate=${to}`] : [])]
    lead.push(`Para continuar, chame de novo com ${next.join(', ')} e pular=${skip + lines.length}.`)
  }
  if (!guide.day && (input.de !== undefined || input.ate !== undefined)) lead.push('Esta tabela não tem dia: vieram os registros sem filtro de data.')
  if (skip === 0) lead.push('', `Guia de ${table}:`, guide.text)
  return toolText(lead.join('\n'), ...(lines.length > 0 ? [lines.join('\n')] : []))
}

// --- Adding an expense -----------------------------------------------------------------------------

const METHODS: Record<string, string> = { pix: 'pix', debito: 'debit', credito: 'credit', dinheiro: 'cash', boleto: 'boleto' }
const METHOD_NAMES: Record<string, string> = { pix: 'Pix', debit: 'débito', credit: 'crédito', cash: 'dinheiro', boleto: 'boleto' }
export const MAX_DAYS_BACK = 90
export const MAX_REAIS = 1_000_000
export const MAX_INSTALLMENTS = 48

export const EXPENSE_TOOL = {
  name: 'registrar_gasto',
  title: 'Registrar gasto',
  description:
    'Registra um gasto no app NoneCash, como o "Lançar gasto" do app. Use quando o usuário contar um gasto e quiser registrar. Sem categoria, o app sugere uma pelas regras dele. No crédito, diga o cartão; uma compra parcelada vira uma linha por parcela, cada uma na sua fatura. Depois, conte o que foi registrado. Corrigir ou apagar é no app.',
  inputSchema: {
    type: 'object',
    properties: {
      valor: { type: 'number', exclusiveMinimum: 0, maximum: MAX_REAIS, description: 'O valor total da compra, em reais (45.9 = R$ 45,90).' },
      descricao: { type: 'string', minLength: 1, maxLength: 80, description: 'Como deve aparecer no app: "Mercado", "Uber", "Farmácia".' },
      forma: { type: 'string', enum: Object.keys(METHODS), description: 'Como foi pago. Sem ela, pix.' },
      cartao: { type: 'string', description: 'No crédito, o nome do cartão como está no app. Sem ele, o cartão padrão dos ajustes, ou o único cartão.' },
      parcelas: { type: 'integer', minimum: 1, maximum: MAX_INSTALLMENTS, default: 1, description: 'No crédito, em quantas vezes.' },
      categoria: { type: 'string', description: 'O nome da categoria como está no app (sem o emoji). Sem ela, a das regras do app, se houver.' },
      data: { type: 'string', pattern: DAY_PATTERN, description: `O dia da compra, AAAA-MM-DD. Sem ela, hoje no horário de Brasília. Vale até ${MAX_DAYS_BACK} dias atrás.` },
    },
    required: ['valor', 'descricao'],
    additionalProperties: false,
  },
  annotations: { title: 'Registrar gasto', readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
}

/** Lowercase, without accents or extra spaces, as the app compares rules and names. */
export const normalize = (text: string): string =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** An id from the call itself, so the same call sent twice finds its expense there and adds nothing. */
async function idOf(parts: unknown[]): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(parts))))
  return `claude-${[...bytes.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')}`
}

export async function addExpense(args: unknown, token: string, backend: Backend, now: Date): Promise<ToolResult> {
  const input = (args ?? {}) as Record<string, unknown>
  const { valor, descricao } = input
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0 || valor > MAX_REAIS) return toolError(`O valor vai em reais, maior que zero e até ${MAX_REAIS}.`)
  const totalCents = Math.round(valor * 100)
  if (typeof descricao !== 'string' || !descricao.trim() || descricao.length > 80) return toolError('A descrição vai como texto, de 1 a 80 letras.')
  const methodName = input.forma ?? 'pix'
  if (typeof methodName !== 'string' || !METHODS[methodName]) return toolError(`A forma é uma destas: ${Object.keys(METHODS).join(', ')}.`)
  const method = METHODS[methodName]
  const today = dayIn(now)
  const date = input.data ?? today
  if (typeof date !== 'string' || !isDayKey(date)) return toolError('A data vai no formato AAAA-MM-DD, como 2026-12-08.')
  if (date > today) return toolError(`${dayText(date)} ainda não chegou: hoje é ${dayText(today)} no horário de Brasília.`)
  if (date < shiftDay(today, -MAX_DAYS_BACK)) return toolError(`Só dá para registrar até ${MAX_DAYS_BACK} dias atrás; gastos mais antigos vão pelo app.`)
  const parts = input.parcelas ?? 1
  if (typeof parts !== 'number' || !Number.isInteger(parts) || parts < 1 || parts > MAX_INSTALLMENTS) return toolError(`parcelas é um número inteiro de 1 a ${MAX_INSTALLMENTS}.`)
  if (parts > 1 && method !== 'credit') return toolError('Só compra no crédito é parcelada.')
  if (parts > totalCents) return toolError('São mais parcelas que centavos.')

  let categories: Row[], cards: Row[], rules: Row[], settings: Row[]
  try {
    ;[categories, cards, rules, settings] = await Promise.all(['categories', 'cards', 'rules', 'settings'].map((c) => all(token, backend, c)))
  } catch (error) {
    console.error('nonecash-mcp: read before add failed', error instanceof Error ? error.message : error)
    return toolError(RETRY)
  }

  let categoryId: string | undefined
  if (input.categoria !== undefined) {
    if (typeof input.categoria !== 'string') return toolError('A categoria vai pelo nome, como está no app.')
    const wanted = normalize(input.categoria)
    const category = categories.find((c) => normalize(String(c.data.name ?? '')) === wanted)
    if (!category) return toolError(`Não há categoria "${input.categoria}" no app. As categorias: ${categories.map((c) => String(c.data.name)).join(', ')}.`)
    categoryId = category.id
  } else {
    const text = normalize(descricao)
    const rule = rules
      .filter((r) => typeof r.data.pattern === 'string' && r.data.pattern && text.includes(normalize(r.data.pattern)) && categories.some((c) => c.id === r.data.categoryId))
      .sort((a, b) => String(b.data.pattern).length - String(a.data.pattern).length)[0]
    categoryId = rule ? String(rule.data.categoryId) : undefined
  }

  let card: Row | undefined
  if (method === 'credit') {
    if (input.cartao !== undefined) {
      if (typeof input.cartao !== 'string') return toolError('O cartão vai pelo nome, como está no app.')
      card = cards.find((c) => normalize(String(c.data.name ?? '')) === normalize(input.cartao as string))
      if (!card) return toolError(`Não há cartão "${input.cartao}" no app. Os cartões: ${cards.map((c) => String(c.data.name)).join(', ') || 'nenhum'}.`)
    } else {
      const defaultId = settings[0]?.data.defaultCardId
      card = cards.find((c) => c.id === defaultId) ?? (cards.length === 1 ? cards[0] : undefined)
      if (!card) return toolError(`Diga o cartão. Os cartões do app: ${cards.map((c) => String(c.data.name)).join(', ') || 'nenhum (cadastre um no app)'}.`)
    }
  } else if (input.cartao !== undefined) return toolError('Cartão só vale no crédito (forma credito).')

  const id = await idOf([date, totalCents, descricao.trim(), method, card?.id, parts, categoryId])
  const firstInvoice = card ? invoiceMonth(date, { closingDay: Number(card.data.closingDay), paymentDay: Number(card.data.paymentDay) }) : undefined
  const base = { date, description: descricao.trim(), method, source: 'claude', ...(categoryId && { categoryId }), ...(card && { cardId: card.id }) }
  const records: NewRecord[] =
    parts === 1
      ? [{ collection: 'expenses', id, data: { ...base, amountCents: totalCents, ...(firstInvoice && { invoiceMonth: firstInvoice }) } }]
      : splitInstallments(totalCents, parts).map((amountCents, i) => ({
          collection: 'expenses',
          id: `${id}:${i + 1}`,
          data: { ...base, amountCents, invoiceMonth: shiftMonth(firstInvoice as string, i), installment: { n: i + 1, total: parts, groupId: id } },
        }))

  let fresh: boolean
  try {
    fresh = await backend.add(token, records, now.getTime())
  } catch (error) {
    console.error('nonecash-mcp: write failed', error instanceof Error ? error.message : error)
    if (error instanceof RefusedWrite) return toolError('O servidor do app não deixou registrar: falta aplicar no Supabase o SQL do NoneCash (veja o README do app).')
    return toolError('Não foi possível registrar no servidor do app. Tente de novo em instantes: o que já tiver sido gravado não se repete.')
  }
  const category = categories.find((c) => c.id === categoryId)
  const how = card ? `no crédito (${String(card.data.name)})${parts > 1 ? ` em ${parts}x` : ''}, fatura de ${monthLabel(firstInvoice as string)}` : `no ${METHOD_NAMES[method]}`
  const what = `${descricao.trim()}, ${money(totalCents)} ${how}, em ${dayText(date)}, categoria ${category ? String(category.data.name) : 'nenhuma'}`
  return toolText(fresh ? `Registrado: ${what}. Aparece no app na próxima sincronização.` : `Já estava registrado: ${what}. Nada foi repetido.`)
}

// --- Paying a bill ---------------------------------------------------------------------------------

export const PAY_TOOL = {
  name: 'marcar_conta_paga',
  title: 'Marcar conta paga',
  description:
    'Marca uma conta recorrente do app NoneCash como paga num mês, como o botão "Paguei" do app: a conta sai da lista do que falta pagar e o pagamento vira um gasto. Use quando o usuário contar que pagou uma conta. Sem valor, vale o valor cadastrado da conta. Depois, conte o que foi marcado. Desfazer é no app.',
  inputSchema: {
    type: 'object',
    properties: {
      conta: { type: 'string', minLength: 1, description: 'O nome da conta como está no app.' },
      mes: { type: 'string', pattern: MONTH_PATTERN, description: 'O mês da conta, AAAA-MM. Sem ele, o mês atual no horário de Brasília.' },
      valor: { type: 'number', exclusiveMinimum: 0, maximum: MAX_REAIS, description: 'O valor pago, em reais, quando difere do cadastrado (conta de luz, por exemplo).' },
      data: { type: 'string', pattern: DAY_PATTERN, description: `O dia do pagamento, AAAA-MM-DD. Sem ela, hoje no horário de Brasília. Vale até ${MAX_DAYS_BACK} dias atrás.` },
    },
    required: ['conta'],
    additionalProperties: false,
  },
  annotations: { title: 'Marcar conta paga', readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}

export async function payBill(args: unknown, token: string, backend: Backend, now: Date): Promise<ToolResult> {
  const input = (args ?? {}) as Record<string, unknown>
  if (typeof input.conta !== 'string' || !input.conta.trim()) return toolError('Diga a conta pelo nome, como está no app.')
  const today = dayIn(now)
  const month = input.mes ?? today.slice(0, 7)
  if (typeof month !== 'string' || !isMonthKey(month)) return toolError('O mês vai no formato AAAA-MM, como 2026-12.')
  const current = today.slice(0, 7)
  if (month > shiftMonth(current, 1) || month < shiftMonth(current, -3)) return toolError('Só dá para marcar contas de três meses atrás até o mês que vem; as outras vão pelo app.')
  const paidOn = input.data ?? today
  if (typeof paidOn !== 'string' || !isDayKey(paidOn)) return toolError('A data vai no formato AAAA-MM-DD, como 2026-12-08.')
  if (paidOn > today) return toolError(`${dayText(paidOn)} ainda não chegou: hoje é ${dayText(today)} no horário de Brasília.`)
  if (paidOn < shiftDay(today, -MAX_DAYS_BACK)) return toolError(`Só dá para marcar até ${MAX_DAYS_BACK} dias atrás; pagamentos mais antigos vão pelo app.`)
  if (input.valor !== undefined && (typeof input.valor !== 'number' || !Number.isFinite(input.valor) || input.valor <= 0 || input.valor > MAX_REAIS))
    return toolError(`O valor vai em reais, maior que zero e até ${MAX_REAIS}.`)

  let bills: Row[], cards: Row[]
  try {
    ;[bills, cards] = await Promise.all(['bills', 'cards'].map((c) => all(token, backend, c)))
  } catch (error) {
    console.error('nonecash-mcp: read before pay failed', error instanceof Error ? error.message : error)
    return toolError(RETRY)
  }
  const wanted = normalize(input.conta)
  const matches = bills.filter((b) => normalize(String(b.data.name ?? '')) === wanted)
  const found = matches.length ? matches : bills.filter((b) => normalize(String(b.data.name ?? '')).includes(wanted))
  if (found.length !== 1) {
    const names = bills.map((b) => String(b.data.name)).join(', ') || 'nenhuma (cadastre em Contas, no app)'
    return toolError(found.length ? `Mais de uma conta tem esse nome: ${found.map((b) => String(b.data.name)).join(', ')}. Diga qual.` : `Não há conta "${input.conta}" no app. As contas: ${names}.`)
  }
  const bill = found[0]
  const name = String(bill.data.name)
  const registered = Number(bill.data.amountCents)
  const amountCents = typeof input.valor === 'number' ? Math.round(input.valor * 100) : registered
  if (!Number.isInteger(amountCents) || amountCents <= 0) return toolError(`A conta ${name} não tem valor no app: diga o valor pago.`)

  const method = String(bill.data.method ?? 'pix')
  const card = method === 'credit' && typeof bill.data.cardId === 'string' ? cards.find((c) => c.id === bill.data.cardId) : undefined
  const expense: Record<string, unknown> = {
    date: paidOn,
    amountCents,
    description: name,
    // As the app's "Paguei": a card bill whose card is gone counts as pix.
    method: card ? 'credit' : method === 'credit' ? 'pix' : method,
    source: 'claude',
    ...(typeof bill.data.categoryId === 'string' && { categoryId: bill.data.categoryId }),
    ...(card && { cardId: card.id, invoiceMonth: invoiceMonth(paidOn, { closingDay: Number(card.data.closingDay), paymentDay: Number(card.data.paymentDay) }) }),
  }
  const records: NewRecord[] = [
    { collection: 'billPayments', id: `${bill.id}:${month}`, data: { billId: bill.id, month, paidOn, amountCents } },
    { collection: 'expenses', id: `bill:${bill.id}:${month}`, data: expense },
  ]

  let fresh: boolean
  try {
    fresh = await backend.add(token, records, now.getTime())
  } catch (error) {
    console.error('nonecash-mcp: pay failed', error instanceof Error ? error.message : error)
    if (error instanceof RefusedWrite) return toolError('O servidor do app não deixou marcar: falta aplicar no Supabase o SQL das contas pagas do NoneCash.')
    return toolError('Não foi possível marcar no servidor do app. Tente de novo em instantes: o que já tiver sido gravado não se repete.')
  }
  const what = `${name}, conta de ${monthLabel(month)}, ${money(amountCents)} pagos em ${dayText(paidOn)}`
  return fresh
    ? toolText(`Marcada como paga: ${what}. Virou um gasto${card ? ` no cartão ${String(card.data.name)}` : ''}. Aparece no app na próxima sincronização.`)
    : toolError(`${name} já tem um pagamento de ${monthLabel(month)} no app (pago, ou pago e desfeito). Nada foi mudado; confira ou marque de novo pelo app.`)
}

const TOOLS = [SUMMARY_TOOL, READ_TOOL, EXPENSE_TOOL, PAY_TOOL]

const RUNS: Record<string, (args: unknown, token: string, backend: Backend, now: Date) => Promise<ToolResult>> = {
  [SUMMARY_TOOL.name]: readSummary,
  [READ_TOOL.name]: readRecords,
  [EXPENSE_TOOL.name]: addExpense,
  [PAY_TOOL.name]: payBill,
}

// --- JSON-RPC --------------------------------------------------------------------------------------

type Id = string | number | null

interface Message {
  jsonrpc?: unknown
  id?: unknown
  method?: unknown
  params?: unknown
}

const rpcError = (id: Id, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } })
const rpcResult = (id: Id, result: unknown) => ({ jsonrpc: '2.0', id, result })

export const INSTRUCTIONS =
  'Dados do NoneCash, o app pessoal de finanças do usuário: gastos, cartões e faturas, categorias com limite, contas recorrentes e investimentos. Para falar dos gastos de um mês, leia antes o resumo_financeiro. Para detalhes ou outros períodos, use ler_registros. Quando ele contar um gasto e quiser registrar, use registrar_gasto; quando contar que pagou uma conta, use marcar_conta_paga.'

async function answer(message: Message, token: string, backend: Backend, now: Date): Promise<object | undefined> {
  const isRequest = typeof message.id === 'string' || typeof message.id === 'number'
  if (message.jsonrpc !== '2.0' || (typeof message.method !== 'string' && !isRequest)) return rpcError(isRequest ? (message.id as Id) : null, -32600, 'Invalid Request')
  if (typeof message.method !== 'string' || !isRequest) return undefined
  const id = message.id as Id
  const params = (message.params ?? {}) as Record<string, unknown>
  switch (message.method) {
    case 'initialize': {
      const asked = params.protocolVersion
      return rpcResult(id, {
        protocolVersion: typeof asked === 'string' && PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'nonecash', title: 'NoneCash', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      })
    }
    case 'ping':
      return rpcResult(id, {})
    case 'tools/list':
      return rpcResult(id, { tools: TOOLS })
    case 'tools/call': {
      const run = typeof params.name === 'string' && Object.prototype.hasOwnProperty.call(RUNS, params.name) ? RUNS[params.name] : undefined
      if (!run) return rpcError(id, -32602, `Unknown tool: ${String(params.name)}`)
      return rpcResult(id, await run(params.arguments, token, backend, now))
    }
    case 'resources/list':
      return rpcResult(id, { resources: [] })
    case 'resources/templates/list':
      return rpcResult(id, { resourceTemplates: [] })
    case 'prompts/list':
      return rpcResult(id, { prompts: [] })
    default:
      return rpcError(id, -32601, `Method not found: ${message.method}`)
  }
}

/** The function's whole HTTP side: the resource metadata, the sign-in check and the MCP endpoint. */
export async function handle(req: Request, config: McpConfig, backend: Backend, now: () => Date = () => new Date()): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  const { pathname } = new URL(req.url)
  if (pathname.includes('/.well-known/oauth-protected-resource')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return json({ error: 'Use GET.' }, 405, { Allow: 'GET, OPTIONS' })
    return json(protectedResource(config))
  }
  const token = bearer(req)
  if (!token) return unauthorized(config, false)
  let user: { id: string } | undefined
  try {
    user = await backend.user(token)
  } catch (error) {
    console.error('nonecash-mcp: auth check failed', error instanceof Error ? error.message : error)
    return json({ error: 'Não foi possível conferir o login no Supabase.' }, 503)
  }
  if (!user) return unauthorized(config, true)
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405, { Allow: 'POST, OPTIONS' })
  const version = req.headers.get('MCP-Protocol-Version')
  if (version && !PROTOCOL_VERSIONS.includes(version)) return json(rpcError(null, -32600, `Unsupported MCP-Protocol-Version: ${version}`), 400)
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return json(rpcError(null, -32700, 'Parse error'), 400)
  }
  const at = now()
  if (Array.isArray(body)) {
    if (body.length === 0) return json(rpcError(null, -32600, 'Invalid Request'), 400)
    const answers = (await Promise.all(body.map((m) => answer(m as Message, token, backend, at)))).filter((a) => a !== undefined)
    return answers.length > 0 ? json(answers) : new Response(null, { status: 202, headers: CORS })
  }
  if (typeof body !== 'object' || body === null) return json(rpcError(null, -32600, 'Invalid Request'), 400)
  const result = await answer(body as Message, token, backend, at)
  return result ? json(result) : new Response(null, { status: 202, headers: CORS })
}
