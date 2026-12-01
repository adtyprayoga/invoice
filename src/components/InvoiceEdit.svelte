<script lang="ts">
  import type { InvoiceDraft } from '$lib/model/draft'

  let { draft, errors, raw, onField, onItem, onAdd, onRemove }: {
    draft: InvoiceDraft
    errors: Record<string, string>
    raw: Record<string, string>
    onField: (field: string, value: string) => void
    onItem: (id: string, field: 'description' | 'quantity' | 'unitPrice', value: string) => void
    onAdd: () => void
    onRemove: (id: string) => void
  } = $props()

  const input = (handler: (value: string) => void) => (event: Event) => handler((event.currentTarget as HTMLInputElement).value)
</script>

<div class="invoice-fields">
  <label>Invoice number<input aria-label="Invoice number" value={draft.invoiceNumber} oninput={input(value => onField('invoiceNumber', value))} /></label>
  <label>Issue date<input aria-label="Issue date" placeholder="YYYY-MM-DD" value={raw.issueDate ?? draft.issueDate ?? ''} oninput={input(value => onField('issueDate', value))} /></label>
  <label>Due date<input aria-label="Due date" placeholder="YYYY-MM-DD" value={raw.dueDate ?? draft.dueDate ?? ''} oninput={input(value => onField('dueDate', value))} /></label>
  <label>Currency<select aria-label="Currency" value={draft.currency} onchange={event => onField('currency', (event.currentTarget as HTMLSelectElement).value)}><option>IDR</option><option>USD</option><option>JPY</option></select></label>
</div>
{#each ['issueDate', 'dueDate'] as field (field)}{#if errors[field]}<p class="field-error">{errors[field]}</p>{/if}{/each}
<div class="parties">
  <label>Seller name<input aria-label="Seller name" value={draft.seller.name} oninput={input(value => onField('seller.name', value))} /></label>
  <label>Client name<input aria-label="Client name" value={draft.client.name} oninput={input(value => onField('client.name', value))} /></label>
  <label>Seller contact<input aria-label="Seller contact" value={draft.seller.contact ?? ''} oninput={input(value => onField('seller.contact', value))} /></label>
  <label>Client contact<input aria-label="Client contact" value={draft.client.contact ?? ''} oninput={input(value => onField('client.contact', value))} /></label>
  <label>Seller address<input aria-label="Seller address" value={draft.seller.address ?? ''} oninput={input(value => onField('seller.address', value))} /></label>
  <label>Client address<input aria-label="Client address" value={draft.client.address ?? ''} oninput={input(value => onField('client.address', value))} /></label>
</div>
<div class="rows">
  {#each draft.items as item (item.id)}
    <div class="edit-row">
      <label>Description<input aria-label="Description" value={item.description} oninput={input(value => onItem(item.id, 'description', value))} /></label>
      <label>Quantity<input aria-label="Quantity" inputmode="decimal" value={raw[`${item.id}.quantity`] ?? item.quantity ?? ''} oninput={input(value => onItem(item.id, 'quantity', value))} /></label>
      <label>Unit price<input aria-label="Unit price" inputmode="decimal" value={raw[`${item.id}.unitPrice`] ?? item.unitPrice ?? ''} oninput={input(value => onItem(item.id, 'unitPrice', value))} /></label>
      {#each ['quantity', 'unitPrice'] as field (field)}{#if errors[`${item.id}.${field}`]}<p class="field-error">{errors[`${item.id}.${field}`]}</p>{/if}{/each}
      <button type="button" class="row-action" aria-label={`Remove ${item.description || 'line'}`} onclick={() => onRemove(item.id)}>Remove</button>
    </div>
  {/each}
</div>
<button type="button" class="row-action" onclick={onAdd}>Add line</button>
<label>Tax rate (%)<input aria-label="Tax rate" inputmode="decimal" value={raw.taxRate ?? draft.taxRate ?? ''} oninput={input(value => onField('taxRate', value))} /></label>
{#if errors.taxRate}<p class="field-error">{errors.taxRate}</p>{/if}
<label>Payment instructions<textarea aria-label="Payment instructions" value={draft.paymentInstructions} oninput={event => onField('paymentInstructions', (event.currentTarget as HTMLTextAreaElement).value)}></textarea></label>
<label>Notes<textarea aria-label="Notes" value={draft.notes} oninput={event => onField('notes', (event.currentTarget as HTMLTextAreaElement).value)}></textarea></label>
