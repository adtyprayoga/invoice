export const CURRENCIES = ['IDR', 'USD', 'JPY'] as const
export type Currency = (typeof CURRENCIES)[number]
export type FieldIssue = { field: string; lineId?: string; message: string }
export type Result<T> = { ok: true; value: T } | { ok: false; issues: readonly FieldIssue[] }

export type Party = { name: string; contact: string | null; address: string | null }
export type InvoiceLine = { id: string; description: string; quantity: string | null; unitPrice: string | null }
export type InvoiceDraft = {
  version: 1
  invoiceNumber: string
  issueDate: string | null
  dueDate: string | null
  currency: Currency
  seller: Party
  client: Party
  items: InvoiceLine[]
  taxRate: string | null
  paymentInstructions: string
  notes: string
}

let nextId = 0
export function lineId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  nextId += 1
  return `line-${Date.now()}-${nextId}`
}

export function newDraft(): InvoiceDraft {
  return {
    version: 1,
    invoiceNumber: '',
    issueDate: null,
    dueDate: null,
    currency: 'IDR',
    seller: { name: '', contact: null, address: null },
    client: { name: '', contact: null, address: null },
    items: [{ id: lineId(), description: '', quantity: null, unitPrice: null }],
    taxRate: null,
    paymentInstructions: '',
    notes: '',
  }
}

export function parseDecimal(value: unknown): string | null | undefined {
  if (value === null) return null
  if (typeof value !== 'string') return undefined
  if (/^-?(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(value)) return value
  return undefined
}

export function validDate(value: unknown): value is string | null {
  if (value === null) return true
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

function nullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

export function parseDraft(input: unknown): Result<InvoiceDraft> {
  const issues: FieldIssue[] = []
  if (!input || typeof input !== 'object') return { ok: false, issues: [{ field: 'draft', message: 'Expected an invoice document' }] }
  const value = input as Record<string, unknown>
  const fail = (field: string, message: string, id?: string) => issues.push(id ? { field, lineId: id, message } : { field, message })
  if (value.version !== 1) fail('version', 'Unsupported invoice schema')
  if (typeof value.invoiceNumber !== 'string') fail('invoiceNumber', 'Expected text')
  if (!validDate(value.issueDate)) fail('issueDate', 'Expected an ISO calendar date')
  if (!validDate(value.dueDate)) fail('dueDate', 'Expected an ISO calendar date')
  if (!CURRENCIES.includes(value.currency as Currency)) fail('currency', 'Unsupported currency')
  for (const party of ['seller', 'client'] as const) {
    const record = value[party] as Record<string, unknown> | undefined
    if (!record || typeof record !== 'object' || typeof record.name !== 'string' || !nullableText(record.contact) || !nullableText(record.address)) {
      fail(party, 'Invalid party details')
    }
  }
  const seen = new Set<string>()
  if (!Array.isArray(value.items)) fail('items', 'Expected line items')
  else for (const item of value.items) {
    if (!item || typeof item !== 'object') { fail('items', 'Invalid line item'); continue }
    const row = item as Record<string, unknown>
    const id = typeof row.id === 'string' ? row.id : ''
    if (!id || seen.has(id)) fail('id', 'Line IDs must be unique and nonblank', id || undefined)
    seen.add(id)
    if (typeof row.description !== 'string') fail('description', 'Expected text', id)
    if (parseDecimal(row.quantity) === undefined) fail('quantity', 'Invalid decimal', id)
    if (parseDecimal(row.unitPrice) === undefined) fail('unitPrice', 'Invalid decimal', id)
  }
  if (parseDecimal(value.taxRate) === undefined) fail('taxRate', 'Invalid decimal')
  if (typeof value.paymentInstructions !== 'string' || typeof value.notes !== 'string') fail('notes', 'Expected text')
  if (issues.length) return { ok: false, issues }
  const seller = value.seller as Party
  const client = value.client as Party
  return { ok: true, value: {
    version: 1,
    invoiceNumber: value.invoiceNumber as string,
    issueDate: value.issueDate as string | null,
    dueDate: value.dueDate as string | null,
    currency: value.currency as Currency,
    seller: { name: seller.name, contact: seller.contact, address: seller.address },
    client: { name: client.name, contact: client.contact, address: client.address },
    items: (value.items as InvoiceLine[]).map(item => ({ id: item.id, description: item.description, quantity: item.quantity, unitPrice: item.unitPrice })),
    taxRate: value.taxRate as string | null,
    paymentInstructions: value.paymentInstructions as string,
    notes: value.notes as string,
  } }
}
