<script lang="ts">
  import { formatMinor, type InvoiceAmounts } from '$lib/model/calculation'
  import type { InvoiceDraft } from '$lib/model/draft'
  import type { EditTarget, InvoiceField, LineField } from '$lib/state/editor.svelte'

  let { draft, amounts, editable = false, onEdit = () => {}, onAdd = () => {}, onRemove = () => {} }: {
    draft: InvoiceDraft
    amounts: InvoiceAmounts
    editable?: boolean
    onEdit?: (target: EditTarget) => void
    onAdd?: () => void
    onRemove?: (id: string) => void
  } = $props()

  const invoice = (field: InvoiceField) => ({ scope: 'invoice', field }) as EditTarget
  const line = (id: string, field: LineField) => ({ scope: 'line', id, field }) as EditTarget
  const partyFields = ['contact', 'address'] as const
</script>

<article class="invoice-paper">
  <header>
    <div><p>INVOICE</p><h1>{#if editable}<button class="paper-field" onclick={() => onEdit(invoice('invoiceNumber'))} aria-label="Edit Invoice number">{draft.invoiceNumber || 'Invoice number'}</button>{:else}{draft.invoiceNumber}{/if}</h1></div>
    <div class="parties-print">
      <strong>{#if editable}<button class="paper-field" onclick={() => onEdit(invoice('seller.name'))} aria-label="Edit Seller name">{draft.seller.name || 'Seller name'}</button>{:else}{draft.seller.name}{/if}</strong>
      {#each partyFields as field (field)}
        {#if editable}<button class="paper-field" onclick={() => onEdit(invoice(`seller.${field}`))} aria-label={`Edit Seller ${field}`}>{draft.seller[field] || `Seller ${field}`}</button>{:else if draft.seller[field]}<p>{draft.seller[field]}</p>{/if}
      {/each}
      <p>Bill to: {#if editable}<button class="paper-field" onclick={() => onEdit(invoice('client.name'))} aria-label="Edit Client name">{draft.client.name || 'Client name'}</button>{:else}{draft.client.name}{/if}</p>
      {#each partyFields as field (field)}
        {#if editable}<button class="paper-field" onclick={() => onEdit(invoice(`client.${field}`))} aria-label={`Edit Client ${field}`}>{draft.client[field] || `Client ${field}`}</button>{:else if draft.client[field]}<p>{draft.client[field]}</p>{/if}
      {/each}
    </div>
  </header>
  <dl class="dates">
    <div><dt>Issue date</dt><dd>{#if editable}<button class="paper-field" onclick={() => onEdit(invoice('issueDate'))} aria-label="Edit Issue date">{draft.issueDate || 'Add date'}</button>{:else}{draft.issueDate}{/if}</dd></div>
    <div><dt>Due date</dt><dd>{#if editable}<button class="paper-field" onclick={() => onEdit(invoice('dueDate'))} aria-label="Edit Due date">{draft.dueDate || 'Optional'}</button>{:else}{draft.dueDate}{/if}</dd></div>
    <div><dt>Currency</dt><dd>{#if editable}<button class="paper-field" onclick={() => onEdit(invoice('currency'))} aria-label="Edit Currency">{draft.currency}</button>{:else}{draft.currency}{/if}</dd></div>
  </dl>
  <table>
    <colgroup><col class="description-column" /><col class="quantity-column" /><col class="price-column" /><col class="amount-column" /></colgroup>
    <thead><tr><th>Description</th><th>Quantity</th><th>Unit price</th><th>Amount</th></tr></thead>
    <tbody>
      {#each draft.items as item, index (item.id)}
        <tr>
          <td>{#if editable}<button class="paper-field" onclick={() => onEdit(line(item.id, 'description'))} aria-label={`Edit Description ${index + 1}`}>{item.description || 'Add description'}</button>{:else}{item.description}{/if}</td>
          <td>{#if editable}<button class="paper-field" onclick={() => onEdit(line(item.id, 'quantity'))} aria-label={`Edit Quantity ${index + 1}`}>{item.quantity ?? '—'}</button>{:else}{item.quantity ?? ''}{/if}</td>
          <td>{#if editable}<button class="paper-field" onclick={() => onEdit(line(item.id, 'unitPrice'))} aria-label={`Edit Unit price ${index + 1}`}>{item.unitPrice ?? '—'}</button>{:else}{item.unitPrice ?? ''}{/if}</td>
          <td>{formatMinor(amounts.lines[index]?.minor ?? null, draft.currency)}</td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if editable}<div class="editor-controls"><button onclick={onAdd}>Add line</button>{#each draft.items as item, index (item.id)}<button aria-label={`Remove line ${index + 1}`} onclick={() => onRemove(item.id)}>Remove {index + 1}</button>{/each}</div>{/if}
  <section class="totals">
    <div data-testid="subtotal"><span>Subtotal</span><strong>{formatMinor(amounts.subtotal, draft.currency)}</strong></div>
    <div data-testid="tax"><span>Tax {#if editable}<button class="paper-field" onclick={() => onEdit(invoice('taxRate'))} aria-label="Edit Tax rate">{draft.taxRate ? `(${draft.taxRate}%)` : '(optional)'}</button>{:else if draft.taxRate}({draft.taxRate}%){/if}</span><strong>{formatMinor(amounts.tax, draft.currency)}</strong></div>
    <div data-testid="total"><span>Total</span><strong>{formatMinor(amounts.total, draft.currency)}</strong></div>
  </section>
  <footer>
    <p>{#if editable}<button class="paper-field" onclick={() => onEdit(invoice('paymentInstructions'))} aria-label="Edit Payment instructions">{draft.paymentInstructions || 'Payment instructions'}</button>{:else}{draft.paymentInstructions}{/if}</p>
    <p>{#if editable}<button class="paper-field" onclick={() => onEdit(invoice('notes'))} aria-label="Edit Notes">{draft.notes || 'Notes'}</button>{:else}{draft.notes}{/if}</p>
  </footer>
</article>
