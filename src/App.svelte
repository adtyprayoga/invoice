<script lang="ts">
  import { tick } from 'svelte'
  import InvoicePaper from '$components/InvoicePaper.svelte'
  import { calculateInvoice } from '$lib/model/calculation'
  import { newDraft, parseDecimal, validDate, type Currency, type InvoiceDraft } from '$lib/model/draft'
  import { preparePrint, type PrintableInvoice } from '$lib/model/printable'
  import { loadDraft, saveDraft } from '$lib/storage/draft'

  const loaded = loadDraft(localStorage)
  let draft = $state<InvoiceDraft>(loaded.status === 'loaded' ? loaded.draft : newDraft())
  let lastRaw = loaded.status === 'loaded' ? loaded.raw : null
  let errors = $state<Record<string, string>>({})
  let raw = $state<Record<string, string>>({})
  let notice = $state(loaded.status === 'unreadable' ? 'The saved draft is unreadable. Its raw data has been preserved.' : '')
  let printable = $state<PrintableInvoice | null>(null)
  let saveChain: Promise<void> = Promise.resolve()
  let amounts = $derived(calculateInvoice(draft))

  function persist() {
    if (loaded.status === 'unreadable' || loaded.status === 'unavailable') return
    const snapshot = JSON.parse(JSON.stringify(draft)) as InvoiceDraft
    saveChain = saveChain.then(async () => {
      const result = await saveDraft(localStorage, snapshot, lastRaw)
      if (result.status === 'saved') lastRaw = result.raw
      else if (result.status === 'conflict') notice = 'A newer draft exists in another tab. Reload before saving.'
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

  async function printInvoice() {
    const active = Object.values(errors)[0]
    if (active) { notice = active; return }
    const result = preparePrint(draft)
    if (!result.ok) { notice = result.issues.map(issue => issue.message).join(' '); return }
    notice = ''
    printable = result.value
    await tick()
    window.print()
  }
</script>

<svelte:head><title>{draft.invoiceNumber || 'New invoice'}</title></svelte:head>
<main class="app-shell">
  <nav class="toolbar" aria-label="Invoice actions">
    <strong>Invoice</strong>
    <button onclick={printInvoice}>Print / Save PDF</button>
  </nav>
  {#if notice}<p class="notice" role="alert">{notice}</p>{/if}
  <div class="editor-sheet"><InvoicePaper {draft} {amounts} editable {errors} {raw} {onField} {onItem} /></div>
</main>
<div class="print-document">{#if printable}<InvoicePaper draft={printable.draft} amounts={printable.amounts} />{/if}</div>
