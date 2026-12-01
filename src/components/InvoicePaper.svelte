<script lang="ts">
  import { formatMinor, type InvoiceAmounts } from '$lib/model/calculation'
  import type { InvoiceDraft } from '$lib/model/draft'
  import InvoiceEdit from './InvoiceEdit.svelte'

  let { draft, amounts, editable = false, errors = {}, raw = {}, onField = () => {}, onItem = () => {}, onAdd = () => {}, onRemove = () => {} }: {
    draft: InvoiceDraft
    amounts: InvoiceAmounts
    editable?: boolean
    errors?: Record<string, string>
    raw?: Record<string, string>
    onField?: (field: string, value: string) => void
    onItem?: (id: string, field: 'description' | 'quantity' | 'unitPrice', value: string) => void
    onAdd?: () => void
    onRemove?: (id: string) => void
  } = $props()
</script>

<article class="invoice-paper">
  {#if editable}
    <InvoiceEdit {draft} {errors} {raw} {onField} {onItem} {onAdd} {onRemove} />
  {:else}
    <header><div><p>INVOICE</p><h1>{draft.invoiceNumber}</h1></div><div><strong>{draft.seller.name}</strong>{#if draft.seller.contact}<p>{draft.seller.contact}</p>{/if}{#if draft.seller.address}<p>{draft.seller.address}</p>{/if}<p>Bill to: {draft.client.name}</p>{#if draft.client.contact}<p>{draft.client.contact}</p>{/if}{#if draft.client.address}<p>{draft.client.address}</p>{/if}</div></header>
    <dl class="dates"><div><dt>Issue date</dt><dd>{draft.issueDate}</dd></div>{#if draft.dueDate}<div><dt>Due date</dt><dd>{draft.dueDate}</dd></div>{/if}</dl>
  {/if}
  <table>
    <thead><tr><th>Description</th><th>Quantity</th><th>Unit price</th><th>Amount</th></tr></thead>
    <tbody>
      {#each draft.items as item, index (item.id)}
        <tr><td>{item.description}</td><td>{item.quantity ?? ''}</td><td>{item.unitPrice ?? ''}</td><td>{formatMinor(amounts.lines[index]?.minor ?? null, draft.currency)}</td></tr>
      {/each}
    </tbody>
  </table>
  <section class="totals" data-testid="total">
    <div><span>Subtotal</span><strong>{formatMinor(amounts.subtotal, draft.currency)}</strong></div>
    <div><span>Tax {draft.taxRate ? `(${draft.taxRate}%)` : ''}</span><strong>{formatMinor(amounts.tax, draft.currency)}</strong></div>
    <div><span>Total</span><strong>{formatMinor(amounts.total, draft.currency)}</strong></div>
  </section>
  {#if !editable && (draft.paymentInstructions || draft.notes)}<footer><p>{draft.paymentInstructions}</p><p>{draft.notes}</p></footer>{/if}
</article>
