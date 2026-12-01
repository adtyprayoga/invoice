import { parseDraft, type InvoiceDraft, type Result } from '$lib/model/draft'

export function encodeDraft(draft: InvoiceDraft): string {
  return JSON.stringify(draft, null, 2)
}

export function decodeDraft(text: string): Result<InvoiceDraft> {
  try { return parseDraft(JSON.parse(text)) }
  catch { return { ok: false, issues: [{ field: 'draft', message: 'The backup is not valid JSON' }] } }
}
