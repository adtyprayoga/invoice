import { cleanup, render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.svelte'

async function enterPrintableInvoice(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(screen.getByLabelText('Currency'), 'USD')
  await user.type(screen.getByLabelText('Invoice number'), 'INV-100')
  await user.type(screen.getByLabelText('Issue date'), '2026-12-01')
  await user.type(screen.getByLabelText('Seller name'), 'Ada Studio')
  await user.type(screen.getByLabelText('Client name'), 'Client Co')
  await user.type(screen.getByLabelText('Description'), 'Design')
  await user.type(screen.getByLabelText('Quantity'), '2')
  await user.type(screen.getByLabelText('Unit price'), '12.50')
}

describe('invoice editor', () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)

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
    await user.clear(screen.getByLabelText('Unit price'))
    await user.type(screen.getByLabelText('Unit price'), '1..5')
    await user.click(screen.getByRole('button', { name: 'Print / Save PDF' }))
    expect(print).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Unit price')
    vi.unstubAllGlobals()
  })

  it('edits and restores optional party contact details and addresses', async () => {
    const user = userEvent.setup()
    const first = render(App)
    await user.type(screen.getByLabelText('Seller contact'), 'billing@seller.test')
    await user.type(screen.getByLabelText('Seller address'), '1 Seller Road')
    await user.type(screen.getByLabelText('Client contact'), 'accounts@client.test')
    await user.type(screen.getByLabelText('Client address'), '2 Client Avenue')
    first.unmount()
    render(App)
    expect(await screen.findByLabelText('Seller contact')).toHaveValue('billing@seller.test')
    expect(screen.getByLabelText('Seller address')).toHaveValue('1 Seller Road')
    expect(screen.getByLabelText('Client contact')).toHaveValue('accounts@client.test')
    expect(screen.getByLabelText('Client address')).toHaveValue('2 Client Avenue')
  })

  it('keeps added rows in order and removes them from restored totals', async () => {
    const user = userEvent.setup()
    const first = render(App)
    await enterPrintableInvoice(user)
    await user.click(screen.getByRole('button', { name: 'Add line' }))
    await user.type(screen.getAllByLabelText('Description')[1]!, 'Second')
    await user.type(screen.getAllByLabelText('Quantity')[1]!, '1')
    await user.type(screen.getAllByLabelText('Unit price')[1]!, '5')
    first.unmount()
    const second = render(App)
    expect((await screen.findAllByLabelText('Description')).map(input => (input as HTMLInputElement).value)).toEqual(['Design', 'Second'])
    expect(screen.getByTestId('total')).toHaveTextContent('$30.00')
    await user.click(screen.getByRole('button', { name: 'Remove Second' }))
    expect(screen.getByTestId('total')).toHaveTextContent('$25.00')
    second.unmount()
    render(App)
    expect(screen.getAllByLabelText('Description')).toHaveLength(1)
  })

  it('leaves the saved draft unchanged for invalid or canceled imports', async () => {
    const user = userEvent.setup()
    render(App)
    await enterPrintableInvoice(user)
    const before = localStorage.getItem('single-invoice:draft:v1')!
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const invalid = new File(['{"version":2}'], 'invalid.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Restore JSON backup'), invalid)
    expect(confirm).not.toHaveBeenCalled()
    expect(localStorage.getItem('single-invoice:draft:v1')).toBe(before)
    const { newDraft } = await import('./lib/model/draft')
    const replacement = { ...newDraft(), invoiceNumber: 'REPLACEMENT' }
    const valid = new File([JSON.stringify(replacement)], 'valid.json', { type: 'application/json' })
    await user.upload(screen.getByLabelText('Restore JSON backup'), valid)
    expect(confirm).toHaveBeenCalledOnce()
    expect(screen.getByLabelText('Invoice number')).toHaveValue('INV-100')
    expect(localStorage.getItem('single-invoice:draft:v1')).toBe(before)
    confirm.mockRestore()
  })
})
