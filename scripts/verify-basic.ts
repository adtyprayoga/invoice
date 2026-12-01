import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'

const url = process.env.INVOICE_URL ?? 'http://127.0.0.1:5173/'
await mkdir('artifacts', { recursive: true })
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  await page.goto(url)
  await page.getByLabel('Currency', { exact: true }).selectOption('USD')
  await page.getByLabel('Invoice number', { exact: true }).fill('INV-CHROMIUM')
  await page.getByLabel('Issue date', { exact: true }).fill('2026-12-01')
  await page.getByLabel('Seller name', { exact: true }).fill('Ada Studio')
  await page.getByLabel('Client name', { exact: true }).fill('Client Co')
  await page.getByLabel('Description', { exact: true }).fill('Design')
  await page.getByLabel('Quantity', { exact: true }).fill('2')
  await page.getByLabel('Unit price', { exact: true }).fill('12.50')
  await page.waitForFunction(() => localStorage.getItem('single-invoice:draft:v1')?.includes('INV-CHROMIUM'))
  await page.reload()
  const preview = await page.getByTestId('total').innerText()
  if (!preview.includes('$25.00')) throw new Error(`Restored preview total mismatch: ${preview}`)
  await page.evaluate(() => { window.print = () => { document.documentElement.dataset.printRequested = 'yes' } })
  await page.getByRole('button', { name: 'Print / Save PDF' }).click()
  await page.waitForFunction(() => document.documentElement.dataset.printRequested === 'yes')
  const path = 'artifacts/task1-chromium.pdf'
  await page.pdf({ path, preferCSSPageSize: true, printBackground: true })
  const text = execFileSync('pdftotext', [path, '-'], { encoding: 'utf8' })
  if (!text.includes('$25.00')) throw new Error(`PDF total mismatch: ${text}`)
  if (!text.includes('INV-CHROMIUM')) throw new Error('PDF invoice number missing')
  console.log(`Chromium edit/reload/PDF: OK\nRestored total: $25.00\nPDF total: $25.00\nPDF: ${path}`)
} finally { await browser.close() }
