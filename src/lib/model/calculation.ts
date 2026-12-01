import type { Currency, InvoiceDraft } from './draft'

export type InvoiceAmounts = {
  lines: { id: string; minor: bigint | null }[]
  subtotal: bigint | null
  tax: bigint | null
  total: bigint | null
}

export const MINOR_DIGITS: Record<Currency, number> = { IDR: 2, USD: 2, JPY: 0 }
const INPUT_SCALE = 6n
const INPUT_UNIT = 10n ** INPUT_SCALE

function decimal(value: string): bigint {
  const negative = value.startsWith('-')
  const [whole = '0', fraction = ''] = value.replace('-', '').split('.')
  const scaled = BigInt(whole) * INPUT_UNIT + BigInt((fraction + '000000').slice(0, 6))
  return negative ? -scaled : scaled
}

function roundRatio(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n) return -roundRatio(-numerator, denominator)
  return (numerator * 2n + denominator) / (denominator * 2n)
}

function lineAmount(quantity: string, unitPrice: string, currency: Currency): bigint {
  const product = decimal(quantity) * decimal(unitPrice)
  const digits = MINOR_DIGITS[currency]
  return roundRatio(product, 10n ** (INPUT_SCALE * 2n - BigInt(digits)))
}

export function calculateInvoice(draft: InvoiceDraft): InvoiceAmounts {
  const lines = draft.items.map(item => ({
    id: item.id,
    minor: item.quantity === null || item.unitPrice === null ? null : lineAmount(item.quantity, item.unitPrice, draft.currency),
  }))
  if (lines.some(line => line.minor === null)) return { lines, subtotal: null, tax: null, total: null }
  const subtotal = lines.reduce((sum, line) => sum + line.minor!, 0n)
  const tax = draft.taxRate === null ? 0n : roundRatio(subtotal * decimal(draft.taxRate), 100n * INPUT_UNIT)
  return { lines, subtotal, tax, total: subtotal + tax }
}

export function formatMinor(value: bigint | null, currency: Currency): string {
  if (value === null) return '—'
  const digits = MINOR_DIGITS[currency]
  return new Intl.NumberFormat(currency === 'IDR' ? 'id-ID' : 'en-US', {
    style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits,
  }).format(Number(value) / 10 ** digits)
}
