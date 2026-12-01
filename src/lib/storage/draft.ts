import type { InvoiceDraft } from '$lib/model/draft'
import { decodeDraft, encodeDraft } from '$lib/io/json'

export const DRAFT_KEY = 'single-invoice:draft:v1'
export type LoadResult =
  | { status: 'absent'; raw: null }
  | { status: 'loaded'; raw: string; draft: InvoiceDraft }
  | { status: 'unreadable'; raw: string }
  | { status: 'unavailable' }
export type SaveResult =
  | { status: 'obsolete' }
  | { status: 'saved'; raw: string }
  | { status: 'conflict'; raw: string | null }
  | { status: 'unavailable' }

export function loadDraft(storage: Storage): LoadResult {
  try {
    const raw = storage.getItem(DRAFT_KEY)
    if (raw === null) return { status: 'absent', raw: null }
    try {
      const parsed = decodeDraft(raw)
      return parsed.ok ? { status: 'loaded', raw, draft: parsed.value } : { status: 'unreadable', raw }
    } catch { return { status: 'unreadable', raw } }
  } catch { return { status: 'unavailable' } }
}

export async function saveDraft(storage: Storage, draft: InvoiceDraft, expectedRaw: string | null, current: () => boolean = () => true): Promise<SaveResult> {
  const raw = encodeDraft(draft)
  const write = (): SaveResult => {
    if (!current()) return { status: 'obsolete' }
    try {
      const current = storage.getItem(DRAFT_KEY)
      if (current !== expectedRaw) return { status: 'conflict', raw: current }
      storage.setItem(DRAFT_KEY, raw)
      return { status: 'saved', raw }
    } catch { return { status: 'unavailable' } }
  }
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('single-invoice:draft-write', { mode: 'exclusive' }, write)
  }
  return write()
}
