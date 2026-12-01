<script lang="ts">
  import { flushSync } from 'svelte'
  import InvoicePaper from '$components/InvoicePaper.svelte'
  import { calculateInvoice } from '$lib/model/calculation'
  import { newDraft, parseDecimal, validDate, type Currency, type InvoiceDraft } from '$lib/model/draft'
  import { preparePrint, type PrintableInvoice } from '$lib/model/printable'
  import { loadDraft, saveDraft, DRAFT_KEY } from '$lib/storage/draft'
  import { decodeDraft, encodeDraft } from '$lib/io/json'
  import { addLine, removeLine, replaceDraft } from '$lib/state/editor.svelte'

  const loaded = loadDraft(localStorage)
  let draft = $state<InvoiceDraft>(loaded.status === 'loaded' ? loaded.draft : newDraft())
  let lastRaw = loaded.status === 'loaded' || loaded.status === 'unreadable' ? loaded.raw : null
  let errors = $state<Record<string, string>>({})
  let raw = $state<Record<string, string>>({})
  let notice = $state(loaded.status === 'unreadable' ? 'The saved draft is unreadable. Its raw data has been preserved.' : '')
  let printable = $state<PrintableInvoice | null>(null)
  let printError = $state('')
  let conflict = $state(false)
  let unreadableRaw = $state(loaded.status === 'unreadable' ? loaded.raw : null)
  let saveChain: Promise<void> = Promise.resolve()
  let amounts = $derived(calculateInvoice(draft))

  function persist() {
    if (unreadableRaw !== null || loaded.status === 'unavailable' || conflict) return
    const snapshot = JSON.parse(JSON.stringify(draft)) as InvoiceDraft
    saveChain = saveChain.then(async () => {
      const result = await saveDraft(localStorage, snapshot, lastRaw)
      if (result.status === 'saved') lastRaw = result.raw
      else if (result.status === 'conflict') { conflict = true; notice = 'A newer draft exists in another tab. Reload it or export your current work before saving.' }
      else if (result.status === 'unavailable') notice = 'Browser storage is unavailable. Export a backup to keep this draft.'
    })
  }

  function valid(key: string, message = '') {
    if (message) errors[key] = message
    else delete errors[key]
    if (!message) delete raw[key]
    errors = { ...errors }
    raw = { ...raw }
  }

  function onField(field: string, value: string) {
    if (field === 'issueDate' || field === 'dueDate' || field === 'taxRate') {
      const parsed = field === 'taxRate' ? parseDecimal(value === '' ? null : value) : (value === '' ? null : value)
      if (parsed === null) { draft[field] = null; valid(field); persist(); return }
      const okay = field === 'taxRate' ? parsed !== undefined : validDate(parsed)
      if (!okay || parsed === undefined) { errors[field] = `${field === 'taxRate' ? 'Tax rate' : 'Date'} is invalid`; raw[field] = value; errors = { ...errors }; raw = { ...raw }; return }
      if (field === 'taxRate') draft.taxRate = parsed
      else draft[field] = parsed
    } else if (field === 'currency') {
      if (draft.items.some(item => item.unitPrice !== null) && !window.confirm('Changing currency does not convert amounts. Continue?')) return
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
    valid(field)
    persist()
  }

  function onItem(id: string, field: 'description' | 'quantity' | 'unitPrice', value: string) {
    const item = draft.items.find(row => row.id === id)
    if (!item) return
    if (field === 'description') item.description = value
    else {
      const parsed = parseDecimal(value === '' ? null : value)
      const key = `${id}.${field}`
      if (parsed === undefined) { errors[key] = `${field === 'unitPrice' ? 'Unit price' : 'Quantity'} is invalid`; raw[key] = value; errors = { ...errors }; raw = { ...raw }; return }
      item[field] = parsed
      valid(key)
    }
    persist()
  }

  function onAdd() { addLine(draft); persist() }
  function onRemove(id: string) { removeLine(draft, id); persist() }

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
    draft = replaceDraft(next)
    errors = {}
    raw = {}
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
    conflict = true
    notice = 'Another tab saved a newer draft. Reload it or export your current work before saving.'
  }

  function reloadSaved() {
    const result = loadDraft(localStorage)
    if (result.status !== 'loaded') { notice = 'The other tab did not leave a readable saved draft.'; return }
    lastRaw = result.raw
    applyReplacement(result.draft)
    notice = 'Reloaded the saved draft.'
  }

  function nativePrint() {
    printable = null
    printError = ''
    const active = Object.values(errors)[0]
    if (active) printError = active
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
  <nav class="toolbar" aria-label="Invoice actions">
    <strong>Invoice</strong>
    <div class="actions"><button onclick={newInvoice}>New Invoice</button><button onclick={exportDraft}>Export JSON</button><label class="file-action">Restore JSON backup<input type="file" aria-label="Restore JSON backup" accept="application/json,.json" onchange={importDraft} /></label><button onclick={printInvoice}>Print / Save PDF</button></div>
  </nav>
  {#if notice}<p class="notice" role="alert">{notice}</p>{/if}
  {#if conflict}<button onclick={reloadSaved}>Reload saved draft</button>{/if}
  {#if unreadableRaw !== null}<button onclick={() => download(unreadableRaw!, 'unreadable-invoice.txt', 'text/plain')}>Download unreadable raw data</button>{/if}
  <div class="editor-sheet"><InvoicePaper {draft} {amounts} editable {errors} {raw} {onField} {onItem} {onAdd} {onRemove} /></div>
</main>
<div class="print-document">{#if printError}<section class="print-diagnostic"><h1>Cannot print invoice</h1><p>{printError}</p></section>{:else if printable}<InvoicePaper draft={printable.draft} amounts={printable.amounts} />{/if}</div>
