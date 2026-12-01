import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newDraft } from '$lib/model/draft'
import { decodeDraft, encodeDraft } from '$lib/io/json'
import { DRAFT_KEY, loadDraft, saveDraft } from './draft'

describe('editable JSON backups', () => {
  it('round-trips stored inputs without derived totals or print state', () => {
    const draft = { ...newDraft(), invoiceNumber: 'BACKUP-1', seller: { name: 'Seller', contact: 'x'.repeat(5001), address: null } }
    const encoded = encodeDraft({ ...draft, total: 'not-a-draft-field' } as typeof draft & { total: string })
    expect(encoded).not.toContain('subtotal')
    expect(encoded).not.toContain('total')
    const decoded = decodeDraft(encoded)
    expect(decoded).toEqual({ ok: true, value: draft })
  })

  it('rejects invalid JSON and unsupported versions', () => {
    expect(decodeDraft('{').ok).toBe(false)
    expect(decodeDraft(JSON.stringify({ ...newDraft(), version: 2 })).ok).toBe(false)
  })
})

describe('draft recovery and competing writers', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined }))

  it('keeps malformed stored data available as raw data', () => {
    localStorage.setItem(DRAFT_KEY, '{broken')
    expect(loadDraft(localStorage)).toEqual({ status: 'unreadable', raw: '{broken' })
  })

  it('checks save generation inside the Web Lock', async () => {
    let grant: (() => void) | undefined
    Object.defineProperty(navigator, 'locks', { configurable: true, value: {
      request: (_name: string, _options: object, callback: () => unknown) => new Promise(resolve => { grant = () => resolve(callback()) }),
    } })
    const pending = saveDraft(localStorage, newDraft(), null, () => false)
    grant!()
    await expect(pending).resolves.toEqual({ status: 'obsolete' })
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull()
    Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
  })

  it('rejects a stale expected raw value instead of overwriting a newer save', async () => {
    const first = { ...newDraft(), invoiceNumber: 'FIRST' }
    const second = { ...newDraft(), invoiceNumber: 'SECOND' }
    const saved = await saveDraft(localStorage, first, null)
    expect(saved.status).toBe('saved')
    const stale = await saveDraft(localStorage, second, null)
    expect(stale).toEqual({ status: 'conflict', raw: JSON.stringify(first) })
    expect(loadDraft(localStorage)).toMatchObject({ status: 'loaded', draft: first })
  })
})
