import { describe, expect, it } from 'vitest'
import { calculateInvoice, formatMinor } from './calculation'
import { newDraft, parseDraft, type InvoiceDraft } from './draft'
import { preparePrint } from './printable'

function draft(currency: 'IDR' | 'USD' | 'JPY'): InvoiceDraft {
  return {
    ...newDraft(),
    invoiceNumber: 'INV-001',
    issueDate: '2026-12-01',
    currency,
    seller: { name: 'Seller', contact: null, address: null },
    client: { name: 'Client', contact: null, address: null },
    items: [{ id: 'row-1', description: 'Work', quantity: '3', unitPrice: '0.335' }],
    taxRate: '7.5',
  }
}

describe('invoice calculations', () => {
  it('rounds each exact line half up before applying tax once', () => {
    const value = draft('USD')
    value.items.push({ id: 'row-2', description: 'More work', quantity: '3', unitPrice: '0.335' })
    const amounts = calculateInvoice(value)
    expect(amounts.lines.map(line => line.minor)).toEqual([101n, 101n])
    expect([amounts.subtotal, amounts.tax, amounts.total]).toEqual([202n, 15n, 217n])
  })

  it('rounds fractional unit prices at zero minor digits for JPY', () => {
    const value = draft('JPY')
    value.items = [{ id: 'row-1', description: 'Work', quantity: '1', unitPrice: '1.5' }]
    expect(calculateInvoice(value).lines[0]?.minor).toBe(2n)
  })

  it('does not display a total while a line amount is incomplete', () => {
    const value = draft('USD')
    value.items[0]!.quantity = null
    expect(calculateInvoice(value).total).toBeNull()
  })

  it('does not calculate totals for zero rows', () => {
    const value = draft('USD')
    value.items = []
    const amounts = calculateInvoice(value)
    expect([amounts.subtotal, amounts.tax, amounts.total]).toEqual([null, null, null])
  })

  it('formats exact minor units beyond the Number precision boundary', () => {
    expect(formatMinor(999999999999999993n, 'USD')).toBe('$9,999,999,999,999,999.93')
  })
})

describe('draft and print validation', () => {
  it('accepts a valid partial draft', () => {
    expect(parseDraft(newDraft()).ok).toBe(true)
  })

  it('rejects malformed persisted values and unsupported versions', () => {
    expect(parseDraft({ ...newDraft(), version: 2 }).ok).toBe(false)
    expect(parseDraft({ ...newDraft(), items: [{ id: 'same', description: 'A', quantity: '1', unitPrice: '1' }, { id: 'same', description: 'B', quantity: '1', unitPrice: '1' }] }).ok).toBe(false)
    expect(parseDraft({ ...newDraft(), items: [{ id: 'row', description: 'A', quantity: '1..5', unitPrice: '1' }] }).ok).toBe(false)
  })

  it('blocks incomplete invoices and due dates before issue', () => {
    expect(preparePrint(newDraft()).ok).toBe(false)
    const early = draft('USD')
    early.dueDate = '2026-11-30'
    expect(preparePrint(early).ok).toBe(false)
  })

  it('allows a complete printable draft and detaches its snapshot', () => {
    const value = draft('USD')
    const result = preparePrint(value)
    expect(result.ok).toBe(true)
    if (result.ok) {
      value.items[0]!.description = 'Changed'
      expect(result.value.draft.items[0]?.description).toBe('Work')
      expect(result.value.amounts.total).toBe(109n)
    }
  })
})
