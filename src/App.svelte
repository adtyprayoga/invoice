<script lang="ts">
  import { flushSync, tick } from 'svelte'
  import InvoicePaper from '$components/InvoicePaper.svelte'
  import InvoiceEdit from '$components/InvoiceEdit.svelte'
  import { calculateInvoice } from '$lib/model/calculation'
  import { newDraft, parseDecimal, validDate, type Currency, type InvoiceDraft } from '$lib/model/draft'
  import { preparePrint, type PrintableInvoice } from '$lib/model/printable'
  import { loadDraft, saveDraft, DRAFT_KEY, type LoadResult } from '$lib/storage/draft'
  import { decodeDraft, encodeDraft } from '$lib/io/json'
  import { addLine, editKey, removeLine, replaceDraft, type ActiveEdit, type EditTarget, type InvoiceField, type LineField } from '$lib/state/editor.svelte'

  let storage: Storage | null = null
  try { storage = window.localStorage } catch { storage = null }
  const loaded: LoadResult = storage ? loadDraft(storage) : { status: 'unavailable' }
  let draft = $state<InvoiceDraft>(loaded.status === 'loaded' ? loaded.draft : newDraft())
  let lastRaw = loaded.status === 'loaded' || loaded.status === 'unreadable' ? loaded.raw : null
  let edits = $state<Record<string, ActiveEdit>>({})
  let editTarget = $state<EditTarget | null>(null)
  let notice = $state(loaded.status === 'unreadable' ? 'The saved draft is unreadable. Its raw data has been preserved.' : '')
  let printable = $state<PrintableInvoice | null>(null)
  let printError = $state('')
  let conflict = $state(false)
  let unreadableRaw = $state(loaded.status === 'unreadable' ? loaded.raw : null)
  let storageBlocked = $state(!storage || loaded.status === 'unavailable')
  let settingsOpen = $state(false)
  let settingsOverlay = $state(!window.matchMedia('(min-width: 1440px)').matches)
  let settingsPanel = $state<HTMLElement>()
  let settingsTrigger = $state<HTMLButtonElement>()
  const currencyTarget = { scope: 'invoice', field: 'currency' } as EditTarget
  const taxTarget = { scope: 'invoice', field: 'taxRate' } as EditTarget
  let generation = 0
  let saveChain: Promise<void> = Promise.resolve()
  let amounts = $derived(calculateInvoice(draft))

  $effect(() => {
    const wide = window.matchMedia('(min-width: 1440px)')
    const updateMode = () => { settingsOverlay = !wide.matches }
    updateMode()
    wide.addEventListener('change', updateMode)
    return () => wide.removeEventListener('change', updateMode)
  })

  $effect(() => {
    if (!settingsOpen || !settingsOverlay) return
    const panel = settingsPanel
    void tick().then(() => {
      if (panel && !panel.contains(document.activeElement)) panel.focus()
    })
  })

  function persist() {
    if (!storage || unreadableRaw !== null || conflict) return
    const ticket = generation
    const snapshot = JSON.parse(JSON.stringify(draft)) as InvoiceDraft
    saveChain = saveChain.then(async () => {
      if (ticket !== generation || !storage) return
      const result = await saveDraft(storage, snapshot, lastRaw, () => ticket === generation)
      if (ticket !== generation || result.status === 'obsolete') return
      if (result.status === 'saved') lastRaw = result.raw
      else if (result.status === 'conflict') {
        generation += 1
        conflict = true
        notice = 'A newer draft exists in another tab. Reload it or export your current work before saving.'
      } else if (result.status === 'unavailable') {
        storageBlocked = true
        notice = 'Browser storage is unavailable. Export a backup to keep this draft.'
      }
    })
  }

  function clearEdit(key: string) {
    delete edits[key]
    edits = { ...edits }
  }

  function closeEditor() {
    if (editTarget) clearEdit(editKey(editTarget))
    editTarget = null
  }

  function rejectEdit(target: EditTarget, value: string, error: string) {
    edits[editKey(target)] = { raw: value, error }
    edits = { ...edits }
  }

  function discardSettingsEdits() {
    clearEdit(editKey(currencyTarget))
    clearEdit(editKey(taxTarget))
  }

  async function openSettings() {
    closeEditor()
    settingsOpen = true
    await tick()
    settingsPanel?.focus()
  }

  async function closeSettings() {
    discardSettingsEdits()
    settingsOpen = false
    await tick()
    settingsTrigger?.focus()
  }

  function onSettingsKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') { closeSettings(); return }
    if (event.key !== 'Tab' || !settingsOverlay || !settingsPanel) return
    const controls = Array.from(settingsPanel.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
    const first = controls[0]
    const last = controls.at(-1)
    if (!first || !last) { event.preventDefault(); settingsPanel.focus(); return }
    if (event.shiftKey && (document.activeElement === settingsPanel || document.activeElement === first)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (document.activeElement === settingsPanel || document.activeElement === last)) {
      event.preventDefault()
      first.focus()
    }
  }

  function openPaperEditor(target: EditTarget) {
    if (settingsOpen) {
      discardSettingsEdits()
      settingsOpen = false
    }
    editTarget = target
  }

  function onField(field: InvoiceField, value: string): boolean | void {
    const target = { scope: 'invoice', field } as EditTarget
    if (field === 'issueDate' || field === 'dueDate' || field === 'taxRate') {
      const parsed = field === 'taxRate' ? parseDecimal(value === '' ? null : value) : (value === '' ? null : value)
      if (parsed === null) { draft[field] = null; clearEdit(editKey(target)); persist(); return }
      const okay = field === 'taxRate' ? parsed !== undefined : validDate(parsed)
      if (!okay || parsed === undefined) { rejectEdit(target, value, `${field === 'taxRate' ? 'Tax rate' : 'Date'} is invalid`); return }
      if (field === 'taxRate') draft.taxRate = parsed
      else draft[field] = parsed
    } else if (field === 'currency') {
      if (draft.items.some(item => item.unitPrice !== null) && !window.confirm('Changing currency does not convert amounts. Continue?')) return false
      draft.currency = value as Currency
    } else if (field === 'seller.name') draft.seller.name = value
    else if (field === 'client.name') draft.client.name = value
    else if (field === 'seller.contact') draft.seller.contact = value || null
    else if (field === 'client.contact') draft.client.contact = value || null
    else if (field === 'seller.address') draft.seller.address = value || null
    else if (field === 'client.address') draft.client.address = value || null
    else if (field === 'invoiceNumber') draft.invoiceNumber = value
    else if (field === 'paymentInstructions') draft.paymentInstructions = value
    else if (field === 'notes') draft.notes = value
    clearEdit(editKey(target))
    persist()
  }

  function onItem(id: string, field: LineField, value: string) {
    const item = draft.items.find(row => row.id === id)
    if (!item) return
    const target = { scope: 'line', id, field } as EditTarget
    if (field === 'description') item.description = value
    else {
      const parsed = parseDecimal(value === '' ? null : value)
      if (parsed === undefined) { rejectEdit(target, value, `${field === 'unitPrice' ? 'Unit price' : 'Quantity'} is invalid`); return }
      item[field] = parsed
    }
    clearEdit(editKey(target))
    persist()
  }

  function onAdd() { addLine(draft); persist() }
  function onRemove(id: string) {
    removeLine(draft, id)
    edits = Object.fromEntries(Object.entries(edits).filter(([key]) => !key.startsWith(`${id}.`)))
    if (editTarget?.scope === 'line' && editTarget.id === id) editTarget = null
    persist()
  }

  function download(text: string, filename: string, type = 'application/json') {
    const url = URL.createObjectURL(new Blob([text], { type }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  function exportDraft() { download(encodeDraft(draft), `${draft.invoiceNumber || 'invoice'}.json`) }

  function applyReplacement(next: InvoiceDraft) {
    generation += 1
    draft = replaceDraft(next)
    edits = {}
    editTarget = null
    settingsOpen = false
    conflict = false
    unreadableRaw = null
    printable = null
    persist()
  }

  function newInvoice() {
    if (window.confirm('Replace the current draft with a new invoice?')) applyReplacement(newDraft())
  }

  async function importDraft(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    const result = decodeDraft(await file.text())
    input.value = ''
    if (!result.ok) { notice = result.issues.map(issue => issue.message).join(' '); return }
    if (!window.confirm('Replace the current draft with this backup?')) return
    notice = ''
    applyReplacement(result.value)
  }

  function onStorage(event: StorageEvent) {
    if (event.key !== DRAFT_KEY || event.newValue === lastRaw) return
    generation += 1
    conflict = true
    notice = 'Another tab saved a newer draft. Reload it or export your current work before saving.'
  }

  function reloadSaved() {
    if (!storage) return
    const result = loadDraft(storage)
    if (result.status !== 'loaded') { notice = 'The other tab did not leave a readable saved draft.'; return }
    generation += 1
    lastRaw = result.raw
    draft = result.draft
    edits = {}
    editTarget = null
    settingsOpen = false
    conflict = false
    unreadableRaw = null
    printable = null
    notice = 'Reloaded the saved draft.'
  }

  function nativePrint() {
    printable = null
    printError = ''
    const active = Object.values(edits)[0]
    if (active) printError = active.error
    else {
      const result = preparePrint(draft)
      if (result.ok) printable = result.value
      else printError = result.issues.map(issue => issue.message).join(' ')
    }
    flushSync()
  }

  function printInvoice() {
    nativePrint()
    notice = printError
    if (printable) window.print()
  }
</script>

<svelte:window onstorage={onStorage} onbeforeprint={nativePrint} />
<svelte:head><title>{draft.invoiceNumber || 'New invoice'}</title></svelte:head>
<main class="app-shell">
  <nav class="toolbar" aria-label="Invoice actions" inert={settingsOpen && settingsOverlay}>
    <strong class="app-title">Invoice</strong>
    <div class="actions">
      <button onclick={newInvoice}>New Invoice</button>
      <details class="backup-actions">
        <summary>Backup</summary>
        <div class="backup-menu"><button onclick={exportDraft}>Export JSON</button><label class="file-action">Restore JSON backup<input type="file" aria-label="Restore JSON backup" accept="application/json,.json" onchange={importDraft} /></label></div>
      </details>
      <button bind:this={settingsTrigger} aria-expanded={settingsOpen} aria-controls="invoice-settings" onclick={() => settingsOpen ? closeSettings() : openSettings()}>Settings</button>
      <button class="primary-action" onclick={printInvoice}>Print / Save PDF</button>
    </div>
  </nav>
  <div class="workspace-notices" inert={settingsOpen && settingsOverlay}>
    {#if storageBlocked}<p class="notice" role="alert">Browser storage is unavailable. Export a backup to keep this draft.</p>{/if}
    {#if notice}<p class="notice" role="alert">{notice}</p>{/if}
    {#if conflict}<button onclick={reloadSaved}>Reload saved draft</button>{/if}
    {#if unreadableRaw !== null}<button onclick={() => download(unreadableRaw!, 'unreadable-invoice.txt', 'text/plain')}>Download unreadable raw data</button>{/if}
  </div>
  <div class="paper-shell" inert={settingsOpen && settingsOverlay}><InvoicePaper {draft} {amounts} editable onEdit={openPaperEditor} {onAdd} {onRemove} /></div>
  {#if editTarget}<InvoiceEdit target={editTarget} {draft} {edits} {onField} {onItem} onClose={closeEditor} />{/if}
  {#if settingsOpen}
    <button class="settings-backdrop" aria-label="Dismiss settings overlay" tabindex="-1" onclick={closeSettings}></button>
    <div id="invoice-settings" class="settings-panel" role="dialog" aria-label="Invoice settings" aria-modal={settingsOverlay ? 'true' : undefined} tabindex="-1" bind:this={settingsPanel} onkeydown={onSettingsKeydown}>
      <div class="settings-heading"><div><p>WORKSPACE</p><h2>Settings</h2></div><button type="button" aria-label="Close settings" onclick={closeSettings}>×</button></div>
      <p class="settings-intro">Invoice defaults</p>
      <InvoiceEdit target={currencyTarget} {draft} {edits} {onField} {onItem} onClose={closeEditor} embedded />
      <InvoiceEdit target={taxTarget} {draft} {edits} {onField} {onItem} onClose={closeEditor} embedded />
    </div>
  {/if}
</main>
<div class="print-document">{#if printError}<section class="print-diagnostic"><h1>Cannot print invoice</h1><p>{printError}</p></section>{:else if printable}<InvoicePaper draft={printable.draft} amounts={printable.amounts} />{/if}</div>
