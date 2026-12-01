import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const url = process.env.INVOICE_URL ?? 'http://127.0.0.1:5173/'
await mkdir('artifacts', { recursive: true })
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true, args: ['--no-sandbox'] })
try {
  const context = await browser.newContext({ acceptDownloads: true })
  const first = await context.newPage()
  const second = await context.newPage()
  await first.goto(url)
  await second.goto(url)
  await first.getByLabel('Invoice number', { exact: true }).fill('TWO-TAB-NEWER')
  await first.waitForFunction(() => localStorage.getItem('single-invoice:draft:v1')?.includes('TWO-TAB-NEWER'))
  await second.getByRole('alert').waitFor()
  const warning = await second.getByRole('alert').innerText()
  if (!warning.includes('Another tab saved a newer draft')) throw new Error(`Conflict missing: ${warning}`)
  await second.getByLabel('Invoice number', { exact: true }).fill('STALE-OVERWRITE')
  await first.waitForTimeout(150)
  const stored = await first.evaluate(() => localStorage.getItem('single-invoice:draft:v1'))
  if (!stored?.includes('TWO-TAB-NEWER') || stored.includes('STALE-OVERWRITE')) throw new Error('Stale tab overwrote newer data')
  const downloadEvent = first.waitForEvent('download')
  await first.getByRole('button', { name: 'Export JSON' }).click()
  const download = await downloadEvent
  const backup = 'artifacts/task2-backup.json'
  await download.saveAs(backup)

  const clean = await browser.newContext({ acceptDownloads: true })
  const restored = await clean.newPage()
  await restored.goto(url)
  restored.once('dialog', dialog => dialog.accept())
  await restored.getByLabel('Restore JSON backup').setInputFiles(backup)
  await restored.waitForFunction(() => (document.querySelector('input[aria-label="Invoice number"]') as HTMLInputElement)?.value === 'TWO-TAB-NEWER')
  const invoiceNumber = await restored.getByLabel('Invoice number', { exact: true }).inputValue()
  console.log(`Two-tab conflict: OK\nStale overwrite blocked: OK\nClean-profile backup restore: OK (${invoiceNumber})\nBackup: ${backup}`)
  await clean.close()
  await context.close()
} finally { await browser.close() }
