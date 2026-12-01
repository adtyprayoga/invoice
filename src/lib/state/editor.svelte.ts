import { lineId, type InvoiceDraft } from '$lib/model/draft'

export function addLine(draft: InvoiceDraft): void {
  draft.items.push({ id: lineId(), description: '', quantity: null, unitPrice: null })
}

export function removeLine(draft: InvoiceDraft, id: string): void {
  draft.items = draft.items.filter(item => item.id !== id)
}

export function replaceDraft(next: InvoiceDraft): InvoiceDraft {
  return structuredClone(next)
}
