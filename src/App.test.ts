import { cleanup, fireEvent, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.svelte'

type User = ReturnType<typeof userEvent.setup>
async function edit(user: User, label: string, value: string, index?: number) {
  await user.click(screen.getByRole('button', { name: new RegExp(`^Edit ${label}${index ? ` ${index}` : ''}`) }))
  await user.type(screen.getByLabelText(label), value)
}
async function openSettings(user: User) {
  await user.click(screen.getByRole('button', { name: 'Settings' }))
}
async function openBackup(user: User) {
  await user.click(screen.getByText('Backup', { exact: true }))
}
async function enterPrintableInvoice(user: User) {
  await openSettings(user)
  await user.selectOptions(screen.getByLabelText('Currency'), 'USD')
  await user.click(screen.getByRole('button', { name: 'Close settings' }))
  await edit(user, 'Invoice number', 'INV-100')
  await edit(user, 'Issue date', '2026-12-01')
  await edit(user, 'Seller name', 'Ada Studio')
  await edit(user, 'Client name', 'Client Co')
  await edit(user, 'Description', 'Design', 1)
  await edit(user, 'Quantity', '2', 1)
  await edit(user, 'Unit price', '12.50', 1)
}

describe('invoice editor', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('restores a valid edit and refuses to print an invalid active price', async () => {
    const user = userEvent.setup()
    const print = vi.fn()
    vi.stubGlobal('print', print)
    const first = render(App)
    await enterPrintableInvoice(user)
    expect(screen.getByTestId('total')).toHaveTextContent('$25.00')
    first.unmount()

    render(App)
    expect(await screen.findByTestId('total')).toHaveTextContent('$25.00')
    await user.click(screen.getByRole('button', { name: /^Edit Unit price 1/ }))
    await user.clear(screen.getByLabelText('Unit price'))
    await user.type(screen.getByLabelText('Unit price'), '1..5')
    await user.click(screen.getByRole('button', { name: 'Print / Save PDF' }))
    expect(print).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Unit price')
  })

  it('edits and restores optional party contact details and addresses', async () => {
    const user = userEvent.setup()
    const first = render(App)
    await edit(user, 'Seller contact', 'billing@seller.test')
    await edit(user, 'Seller address', '1 Seller Road')
    await edit(user, 'Client contact', 'accounts@client.test')
    await edit(user, 'Client address', '2 Client Avenue')
    first.unmount()
    render(App)
    for (const [label, value] of [['Seller contact', 'billing@seller.test'], ['Seller address', '1 Seller Road'], ['Client contact', 'accounts@client.test'], ['Client address', '2 Client Avenue']] as const) {
      await user.click(screen.getByRole('button', { name: new RegExp(`^Edit ${label}`) }))
      expect(screen.getByLabelText(label)).toHaveValue(value)
    }
  })

  it('keeps added rows in order and removes them from restored totals', async () => {
    const user = userEvent.setup()
    const first = render(App)
    await enterPrintableInvoice(user)
    await user.click(screen.getByRole('button', { name: 'Add line' }))
    await edit(user, 'Description', 'Second', 2)
    await edit(user, 'Quantity', '1', 2)
    await edit(user, 'Unit price', '5', 2)
    first.unmount()
    const second = render(App)
    expect(await screen.findByRole('button', { name: /^Edit Description 2/ })).toHaveTextContent('Second')
    expect(screen.getByTestId('total')).toHaveTextContent('$30.00')
    await user.click(screen.getByRole('button', { name: 'Remove line 2' }))
    expect(screen.getByTestId('total')).toHaveTextContent('$25.00')
    second.unmount()
    render(App)
    expect(screen.queryByRole('button', { name: /^Edit Description 2/ })).not.toBeInTheDocument()
  })

  it('clears invalid input with its deleted row', async () => {
    const user = userEvent.setup()
    const print = vi.fn()
    vi.stubGlobal('print', print)
    render(App)
    await enterPrintableInvoice(user)
    await user.click(screen.getByRole('button', { name: 'Add line' }))
    await edit(user, 'Unit price', '1..5', 2)
    await user.click(screen.getByRole('button', { name: 'Remove line 2' }))
    await user.click(screen.getByRole('button', { name: 'Print / Save PDF' }))
    expect(print).toHaveBeenCalledOnce()
  })

  it('discards invalid input when its editor is closed', async () => {
    const user = userEvent.setup()
    const print = vi.fn()
    vi.stubGlobal('print', print)
    render(App)
    await enterPrintableInvoice(user)
    await fireEvent.input(screen.getByLabelText('Unit price'), { target: { value: '1..5' } })
    await user.click(screen.getByRole('button', { name: 'Close editor' }))
    await user.click(screen.getByRole('button', { name: 'Print / Save PDF' }))
    expect(print).toHaveBeenCalledOnce()
  })

  it('resumes autosave after reloading a valid draft over an unreadable one', async () => {
    const { DRAFT_KEY } = await import('./lib/storage/draft')
    const { newDraft } = await import('./lib/model/draft')
    const user = userEvent.setup()
    localStorage.setItem(DRAFT_KEY, 'unreadable')
    render(App)
    const saved = JSON.stringify({ ...newDraft(), invoiceNumber: 'RECOVERED' })
    localStorage.setItem(DRAFT_KEY, saved)
    window.dispatchEvent(new StorageEvent('storage', { key: DRAFT_KEY, newValue: saved }))
    await user.click(await screen.findByRole('button', { name: 'Reload saved draft' }))
    await edit(user, 'Seller name', 'Recovered Seller')
    expect(localStorage.getItem(DRAFT_KEY)).toContain('Recovered Seller')
  })

  it('restores editor-produced long contact values', async () => {
    const user = userEvent.setup()
    const contact = `seller-${'x'.repeat(5001)}`
    const first = render(App)
    await user.click(screen.getByRole('button', { name: /^Edit Seller contact/ }))
    await fireEvent.input(screen.getByLabelText('Seller contact'), { target: { value: contact } })
    first.unmount()
    render(App)
    await user.click(await screen.findByRole('button', { name: /^Edit Seller contact/ }))
    expect(screen.getByLabelText('Seller contact')).toHaveValue(contact)
  })

  it('reverts the currency control when the change is rejected', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(App)
    await edit(user, 'Unit price', '1', 1)
    await openSettings(user)
    await user.selectOptions(screen.getByLabelText('Currency'), 'USD')
    expect(screen.getByLabelText('Currency')).toHaveValue('IDR')
  })

  it('keeps Settings closed by default and commits currency and tax through the shared editor', async () => {
    const user = userEvent.setup()
    render(App)
    expect(screen.queryByRole('dialog', { name: 'Invoice settings' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Edit Currency/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Edit Tax rate/ })).not.toBeInTheDocument()
    await openSettings(user)
    await user.selectOptions(screen.getByLabelText('Currency'), 'USD')
    await user.type(screen.getByLabelText('Tax rate'), '7.5')
    await user.click(screen.getByRole('button', { name: 'Close settings' }))
    expect(screen.getByText('USD', { exact: true })).toBeInTheDocument()
    expect(screen.getByTestId('tax')).toHaveTextContent('(7.5%)')
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus()
    await openSettings(user)
    expect(screen.getByLabelText('Currency')).toHaveValue('USD')
    expect(screen.getByLabelText('Tax rate')).toHaveValue('7.5')
  })

  it('discards a hidden invalid setting and restores a visible paper editor', async () => {
    const user = userEvent.setup()
    const print = vi.fn()
    vi.stubGlobal('print', print)
    render(App)
    await enterPrintableInvoice(user)
    await openSettings(user)
    await fireEvent.input(screen.getByLabelText('Tax rate'), { target: { value: '7..5' } })
    expect(screen.getByText('Tax rate is invalid')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Edit Invoice number/ }))
    expect(screen.queryByRole('dialog', { name: 'Invoice settings' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Invoice number')).toHaveValue('INV-100')
    await user.click(screen.getByRole('button', { name: 'Close editor' }))
    await user.click(screen.getByRole('button', { name: 'Print / Save PDF' }))
    expect(print).toHaveBeenCalledOnce()
  })

  it('includes visible invoice values in clickable field accessible names', async () => {
    const user = userEvent.setup()
    render(App)
    await enterPrintableInvoice(user)
    expect(screen.getByRole('button', { name: 'Edit Invoice number: INV-100' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit Seller name: Ada Studio' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit Quantity 1: 2' })).toBeInTheDocument()
  })

  it('stays editable and reports blocked storage when the localStorage getter throws', async () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError') })
    const user = userEvent.setup()
    render(App)
    expect(screen.getByRole('alert')).toHaveTextContent('Browser storage is unavailable')
    await edit(user, 'Invoice number', 'UNSAVED-BUT-EDITABLE')
    expect(screen.getByLabelText('Invoice number')).toHaveValue('UNSAVED-BUT-EDITABLE')
    await openBackup(user)
    expect(screen.getByRole('button', { name: 'Export JSON' })).toBeEnabled()
  })

  it('shows no totals after the only row is removed', async () => {
    const user = userEvent.setup()
    render(App)
    await user.click(screen.getByRole('button', { name: 'Remove line 1' }))
    expect(screen.getByTestId('subtotal')).toHaveTextContent('—')
    expect(screen.getByTestId('tax')).toHaveTextContent('—')
    expect(screen.getByTestId('total')).toHaveTextContent('—')
  })

  it('leaves the saved draft unchanged for invalid or canceled imports', async () => {
    const user = userEvent.setup()
    render(App)
    await enterPrintableInvoice(user)
    const before = localStorage.getItem('single-invoice:draft:v1')!
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await openBackup(user)
    const invalid = new File(['{"version":2}'], 'invalid.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Restore JSON backup'), invalid)
    expect(confirm).not.toHaveBeenCalled()
    expect(localStorage.getItem('single-invoice:draft:v1')).toBe(before)
    const { newDraft } = await import('./lib/model/draft')
    const replacement = { ...newDraft(), invoiceNumber: 'REPLACEMENT' }
    const valid = new File([JSON.stringify(replacement)], 'valid.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Restore JSON backup'), valid)
    expect(confirm).toHaveBeenCalledOnce()
    await user.click(screen.getByRole('button', { name: /^Edit Invoice number/ }))
    expect(screen.getByLabelText('Invoice number')).toHaveValue('INV-100')
    expect(localStorage.getItem('single-invoice:draft:v1')).toBe(before)
  })
})
