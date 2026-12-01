<script lang="ts">
  import type { InvoiceDraft } from '$lib/model/draft'
  import { editKey, type ActiveEdit, type EditTarget, type InvoiceField, type LineField } from '$lib/state/editor.svelte'

  let { target, draft, edits, onField, onItem, onClose, embedded = false }: {
    target: EditTarget
    draft: InvoiceDraft
    edits: Record<string, ActiveEdit>
    onField: (field: InvoiceField, value: string) => boolean | void
    onItem: (id: string, field: LineField, value: string) => void
    onClose: () => void
    embedded?: boolean
  } = $props()

  const labels: Record<InvoiceField | LineField, string> = {
    invoiceNumber: 'Invoice number', issueDate: 'Issue date', dueDate: 'Due date', currency: 'Currency',
    'seller.name': 'Seller name', 'seller.contact': 'Seller contact', 'seller.address': 'Seller address',
    'client.name': 'Client name', 'client.contact': 'Client contact', 'client.address': 'Client address',
    taxRate: 'Tax rate', paymentInstructions: 'Payment instructions', notes: 'Notes',
    description: 'Description', quantity: 'Quantity', unitPrice: 'Unit price',
  }
  let field = $derived(target.field)
  let label = $derived(labels[target.field])
  let item = $derived(target.scope === 'line' ? draft.items.find(row => row.id === target.id) : undefined)
  let committed = $derived.by(() => {
    if (target.scope === 'line') return item?.[target.field] ?? ''
    if (target.field === 'seller.name' || target.field === 'seller.contact' || target.field === 'seller.address') return draft.seller[target.field.split('.')[1] as 'name' | 'contact' | 'address'] ?? ''
    if (target.field === 'client.name' || target.field === 'client.contact' || target.field === 'client.address') return draft.client[target.field.split('.')[1] as 'name' | 'contact' | 'address'] ?? ''
    return draft[target.field] ?? ''
  })
  let active = $derived(edits[editKey(target)])
  let value = $derived(active?.raw ?? String(committed))

  function update(next: string) {
    if (target.scope === 'line') onItem(target.id, target.field as LineField, next)
    else onField(target.field as InvoiceField, next)
  }
</script>

<div class="field-editor" class:edit-popover={!embedded} class:settings-field={embedded} role={embedded ? undefined : 'dialog'} aria-label={embedded ? undefined : 'Editor panel'} tabindex="-1" onkeydown={event => { if (!embedded && event.key === 'Escape') onClose() }}>
  {#if !embedded}<div class="edit-heading"><strong>{label}</strong><button type="button" aria-label="Close editor" onclick={onClose}>×</button></div>{/if}
  {#if field === 'currency'}
    <label>{label}<select aria-label={label} value={committed} onchange={event => { const select = event.currentTarget as HTMLSelectElement; if (onField('currency', select.value) === false) select.value = draft.currency }}><option>IDR</option><option>USD</option><option>JPY</option></select></label>
  {:else if field === 'paymentInstructions' || field === 'notes'}
    <label>{label}<textarea aria-label={label} {value} oninput={event => update((event.currentTarget as HTMLTextAreaElement).value)}></textarea></label>
  {:else}
    <label>{label}<input aria-label={label} {value} placeholder={field === 'issueDate' || field === 'dueDate' ? 'YYYY-MM-DD' : ''} inputmode={field === 'quantity' || field === 'unitPrice' || field === 'taxRate' ? 'decimal' : 'text'} oninput={event => update((event.currentTarget as HTMLInputElement).value)} /></label>
  {/if}
  {#if active}<p class="field-error">{active.error}</p>{/if}
</div>
