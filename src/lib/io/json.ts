import { parseDraft, type InvoiceDraft, type Result } from '$lib/model/draft'

export function encodeDraft(draft: InvoiceDraft): string {
  const parsed = parseDraft(draft)
  if (!parsed.ok) throw new Error('Cannot encode an invalid invoice draft')
  return JSON.stringify(parsed.value)
}

export function decodeDraft(text: string): Result<InvoiceDraft> {
  try { return parseDraft(JSON.parse(text)) }
  catch { return { ok: false, issues: [{ field: 'draft', message: 'The backup is not valid JSON' }] } }
}
