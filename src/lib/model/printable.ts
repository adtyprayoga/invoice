import { calculateInvoice, type InvoiceAmounts } from './calculation'
import type { FieldIssue, InvoiceDraft, Result } from './draft'

export type PrintableInvoice = { draft: InvoiceDraft; amounts: InvoiceAmounts }

export function preparePrint(draft: InvoiceDraft): Result<PrintableInvoice> {
  const issues: FieldIssue[] = []
  const require = (condition: boolean, field: string, message: string, lineId?: string) => {
    if (!condition) issues.push(lineId ? { field, message, lineId } : { field, message })
  }
  require(draft.invoiceNumber.trim().length > 0, 'invoiceNumber', 'Invoice number is required')
  require(draft.issueDate !== null, 'issueDate', 'Issue date is required')
  require(draft.seller.name.trim().length > 0, 'seller', 'Seller name is required')
  require(draft.client.name.trim().length > 0, 'client', 'Client name is required')
  require(draft.items.length > 0, 'items', 'At least one line is required')
  for (const item of draft.items) {
    require(item.description.trim().length > 0, 'description', 'Description is required', item.id)
    require(item.quantity !== null && Number(item.quantity) > 0, 'quantity', 'Quantity must be greater than zero', item.id)
    require(item.unitPrice !== null && Number(item.unitPrice) >= 0, 'unitPrice', 'Unit price must be nonnegative', item.id)
  }
  require(!draft.dueDate || !draft.issueDate || draft.dueDate >= draft.issueDate, 'dueDate', 'Due date cannot precede issue date')
  require(draft.taxRate === null || (Number(draft.taxRate) >= 0 && Number(draft.taxRate) <= 100), 'taxRate', 'Tax rate must be between 0 and 100')
  if (issues.length) return { ok: false, issues }
  const snapshot = JSON.parse(JSON.stringify(draft)) as InvoiceDraft
  return { ok: true, value: { draft: snapshot, amounts: calculateInvoice(snapshot) } }
}
