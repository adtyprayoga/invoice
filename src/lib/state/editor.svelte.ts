import { lineId, type InvoiceDraft } from '$lib/model/draft'

export type InvoiceField = 'invoiceNumber' | 'issueDate' | 'dueDate' | 'currency' | 'seller.name' | 'seller.contact' | 'seller.address' | 'client.name' | 'client.contact' | 'client.address' | 'taxRate' | 'paymentInstructions' | 'notes'
export type LineField = 'description' | 'quantity' | 'unitPrice'
export type EditTarget = { scope: 'invoice'; field: InvoiceField } | { scope: 'line'; id: string; field: LineField }
export type ActiveEdit = { raw: string; error: string }

export function editKey(target: EditTarget): string {
  return target.scope === 'invoice' ? target.field : `${target.id}.${target.field}`
}

export function addLine(draft: InvoiceDraft): void {
  draft.items.push({ id: lineId(), description: '', quantity: null, unitPrice: null })
}

export function removeLine(draft: InvoiceDraft, id: string): void {
  draft.items = draft.items.filter(item => item.id !== id)
}

export function replaceDraft(next: InvoiceDraft): InvoiceDraft {
  return structuredClone(next)
}
