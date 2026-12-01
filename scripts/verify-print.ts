import { chromium, type Page } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { newDraft } from '../src/lib/model/draft'

const url = process.env.INVOICE_URL ?? 'http://127.0.0.1:5173/'
await mkdir('artifacts', { recursive: true })
const fixture = {
  ...newDraft(), invoiceNumber: 'PRINT-60', issueDate: '2026-12-01', currency: 'USD' as const,
  seller: { name: 'Ada Studio', contact: null, address: null }, client: { name: 'Client Co', contact: null, address: null },
  items: Array.from({ length: 60 }, (_, index) => ({
    id: `print-row-${index + 1}`, description: `ROW-${String(index + 1).padStart(3, '0')} detailed professional services with a deliberately long description that wraps across the table cell`,
    quantity: '1', unitPrice: '1',
  })),
}

function pdfText(path: string): string { return execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }) }
function normalized(text: string): string { return text.replace(/\s+/g, ' ').trim() }
function pageCount(path: string): number {
  const info = execFileSync('pdfinfo', [path], { encoding: 'utf8' })
  if (!info.includes('(A4)')) throw new Error(`Non-A4 output: ${info}`)
  return Number(info.match(/^Pages:\s+(\d+)$/m)?.[1])
}
async function renderPdf(page: Page, path: string) {
  await page.pdf({ path, preferCSSPageSize: true, printBackground: true })
}
function checkInvoice(path: string) {
  const pages = pageCount(path)
  if (pages < 2) throw new Error(`Expected multipage output, got ${pages}`)
  const text = pdfText(path)
  for (let row = 1; row <= 60; row++) {
    const label = `ROW-${String(row).padStart(3, '0')}`
    const count = text.split(label).length - 1
    if (count !== 1) throw new Error(`${label} appears ${count} times`)
  }
  for (let page = 1; page <= pages; page++) {
    const pageText = execFileSync('pdftotext', ['-f', String(page), '-l', String(page), '-layout', path, '-'], { encoding: 'utf8' })
    if (!normalized(pageText).includes('Description') || !normalized(pageText).includes('Amount')) throw new Error(`Missing repeated table header on page ${page}`)
    if (/Print \/ Save PDF|Export JSON|New Invoice/.test(pageText)) throw new Error(`App controls leaked onto page ${page}`)
    if (pageText.includes('$60.00')) {
      for (const label of ['Subtotal', 'Tax', 'Total']) if (!pageText.includes(label)) throw new Error(`${label} detached from total on page ${page}`)
    }
  }
  if (!text.includes('$60.00')) throw new Error('Expected total $60.00 missing')
  return normalized(text)
}

const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] })
try {
  const context = await browser.newContext()
  const desktop = await context.newPage()
  await desktop.setViewportSize({ width: 1280, height: 900 })
  await desktop.goto(url)
  await desktop.evaluate(value => localStorage.setItem('single-invoice:draft:v1', JSON.stringify(value)), fixture)
  await desktop.reload()
  await renderPdf(desktop, 'artifacts/print-desktop.pdf')
  const desktopText = checkInvoice('artifacts/print-desktop.pdf')

  const phone = await context.newPage()
  await phone.setViewportSize({ width: 390, height: 844 })
  await phone.goto(url)
  await renderPdf(phone, 'artifacts/print-phone.pdf')
  const phoneText = checkInvoice('artifacts/print-phone.pdf')
  if (desktopText !== phoneText) throw new Error('Phone and desktop invoice text differ')

  await desktop.getByLabel('Unit price', { exact: true }).first().fill('1..5')
  await desktop.pdf({ path: 'artifacts/print-invalid.pdf', preferCSSPageSize: true })
  const invalidText = pdfText('artifacts/print-invalid.pdf')
  if (!invalidText.includes('Cannot print invoice') || !invalidText.includes('Unit price is invalid')) throw new Error('Native print did not show the active-edit diagnostic')
  if (invalidText.includes('ROW-001')) throw new Error('Invalid native print leaked invoice content')
  console.log(`A4 multipage: OK (${pageCount('artifacts/print-desktop.pdf')} pages)\n60 unique rows and repeated headers: OK\nTotals kept together: OK\nPhone/desktop text parity: OK\nNative invalid-print diagnostic: OK`)
} finally { await browser.close() }
