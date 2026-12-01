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
  await first.getByLabel('Invoice number', { exact: true }).fill('TAB-ONE')
  await second.getByRole('alert').waitFor()
  const conflict = await second.getByRole('alert').innerText()
  if (!conflict.includes('Another tab saved a newer draft')) throw new Error(`Missing conflict: ${conflict}`)
  await second.getByLabel('Seller name', { exact: true }).fill('STALE-EDIT')
  const saved = await first.evaluate(() => localStorage.getItem('single-invoice:draft:v1'))
  if (saved?.includes('STALE-EDIT')) throw new Error('Stale tab overwrote the newer draft')
  const downloadPromise = first.waitForEvent('download')
  await first.getByRole('button', { name: 'Export JSON' }).click()
  const download = await downloadPromise
  const backup = 'artifacts/task2-backup.json'
  await download.saveAs(backup)

  const clean = await browser.newContext()
  const restored = await clean.newPage()
  await restored.goto(url)
  restored.once('dialog', dialog => dialog.accept())
  await restored.getByLabel('Restore JSON backup', { exact: true }).setInputFiles(backup)
  await restored.waitForFunction(() => localStorage.getItem('single-invoice:draft:v1')?.includes('TAB-ONE'))
  const value = await restored.getByLabel('Invoice number', { exact: true }).inputValue()
  if (value !== 'TAB-ONE') throw new Error(`Restore mismatch: ${value}`)
  console.log(`Two-tab conflict: OK\nStale overwrite blocked: OK\nBackup restored in clean profile: ${value}\nBackup: ${backup}`)
  await clean.close()
} finally { await browser.close() }
