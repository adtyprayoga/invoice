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
})
