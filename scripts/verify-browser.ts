import { chromium, type Browser, type Page } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { newDraft, type InvoiceDraft } from '../src/lib/model/draft'

const executablePath = execFileSync('which', [process.env.CHROMIUM ?? 'chromium'], { encoding: 'utf8' }).trim()
for (const tool of ['pdfinfo', 'pdftotext']) execFileSync('which', [tool], { stdio: 'pipe' })
const artifacts = await mkdtemp(join(tmpdir(), 'invoice-browser-'))
const port = await new Promise<number>((resolve, reject) => {
  const server = createServer()
  server.once('error', reject)
  server.listen(0, '127.0.0.1', () => { const address = server.address(); if (typeof address === 'object' && address) resolve(address.port); server.close() })
})
const server = spawn('bun', ['run', 'dev', '--', '--port', String(port), '--strictPort'], { cwd: process.cwd(), detached: true, stdio: 'ignore' })
const url = `http://127.0.0.1:${port}/`
let browser: Browser | undefined
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function edit(page: Page, label: string, value: string, index?: number, keepOpen = false) {
  await page.getByRole('button', { name: new RegExp(`^Edit ${label}${index ? ` ${index}` : ''}`) }).click()
  await page.getByLabel(label, { exact: true }).fill(value)
  if (!keepOpen) await page.getByRole('button', { name: 'Close editor', exact: true }).click()
}
async function openSettings(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('dialog', { name: 'Invoice settings' }).waitFor()
}
async function openBackup(page: Page) {
  await page.getByText('Backup', { exact: true }).click()
}
function fixture(): InvoiceDraft {
  return { ...newDraft(), invoiceNumber: 'EXACT-001', issueDate: '2026-12-01', currency: 'USD',
    seller: { name: 'Ada Studio', contact: null, address: null }, client: { name: 'Client Co', contact: null, address: null },
    items: [{ id: 'exact-row', description: 'Exact amount', quantity: '999999', unitPrice: '9999999999.99' }] }
}
async function seed(page: Page, draft: InvoiceDraft) {
  await page.goto(url)
  await page.evaluate(value => localStorage.setItem('single-invoice:draft:v1', JSON.stringify(value)), draft)
  await page.reload()
}
async function waitSaved(page: Page, expected: { invoiceNumber: string; quantity?: string; unitPrice?: string }) {
  await page.waitForFunction(want => {
    const raw = localStorage.getItem('single-invoice:draft:v1')
    if (!raw) return false
    const value = JSON.parse(raw)
    return value.invoiceNumber === want.invoiceNumber && (!want.quantity || value.items[0]?.quantity === want.quantity) && (!want.unitPrice || value.items[0]?.unitPrice === want.unitPrice)
  }, expected)
}
function pdfText(path: string): string { return execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' }) }
function normalized(text: string): string { return text.replace(/\s+/g, ' ').trim() }
function pageCount(path: string): number {
  const info = execFileSync('pdfinfo', [path], { encoding: 'utf8' })
  if (!info.includes('(A4)')) throw new Error(`Non-A4 output: ${info}`)
  const match = info.match(/^Pages:\s+(\d+)$/m)
  if (!match || Number(match[1]) < 1) throw new Error(`Invalid page count: ${info}`)
  return Number(match[1])
}

async function checkExactAndScreen(browser: Browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  await page.goto(url)
  await openSettings(page)
  await page.getByLabel('Currency', { exact: true }).selectOption('USD')
  await page.getByRole('button', { name: 'Close settings', exact: true }).click()
  for (const [label, value] of [['Invoice number', 'EXACT-001'], ['Issue date', '2026-12-01'], ['Seller name', 'Ada Studio'], ['Client name', 'Client Co'], ['Description', 'Exact amount'], ['Quantity', '999999'], ['Unit price', '9999999999.99']] as const) {
    await edit(page, label, value, ['Description', 'Quantity', 'Unit price'].includes(label) ? 1 : undefined)
  }
  await waitSaved(page, { invoiceNumber: 'EXACT-001', quantity: '999999', unitPrice: '9999999999.99' })
  await page.reload()
  const exact = '$9,999,989,999,990,000.01'
  if (!normalized(await page.getByTestId('subtotal').innerText()).endsWith(exact)) throw new Error('Preview lost exact minor units')
  if (await page.locator('.invoice-paper table').count() !== 1) throw new Error('Duplicate paper table')
  const path = join(artifacts, 'exact.pdf')
  await page.pdf({ path, preferCSSPageSize: true })
  const text = normalized(pdfText(path))
  if (!text.includes(`Subtotal ${exact}`) || !text.includes(`Total ${exact}`)) throw new Error(`PDF exact label/value mismatch: ${text}`)
  await edit(page, 'Unit price', '1..5', 1, true)
  const invalid = join(artifacts, 'invalid-open.pdf')
  await page.pdf({ path: invalid, preferCSSPageSize: true })
  const invalidText = pdfText(invalid)
  if (!invalidText.includes('Cannot print invoice') || !invalidText.includes('Unit price is invalid') || invalidText.includes('EXACT-001')) throw new Error('Open invalid field did not produce native-print diagnostic')
  await page.close()

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await seed(mobile, fixture())
  if (!await mobile.locator('.invoice-paper table').isVisible() || !await mobile.getByText('$9,999,989,999,990,000.01', { exact: true }).first().isVisible()) throw new Error('Mobile paper hid amounts')
  await mobile.getByRole('button', { name: /^Edit Unit price 1/ }).click()
  const sheet = await mobile.getByRole('dialog', { name: 'Editor panel' }).boundingBox()
  if (!sheet || Math.abs(sheet.y + sheet.height - 844) > 2) throw new Error(`Mobile editor is not a bottom sheet: ${JSON.stringify(sheet)}`)
  await mobile.close()
  console.log('exact preview/PDF cents, single paper, mobile amounts/sheet, invalid native print: OK')
}

async function checkWorkspace(browser: Browser) {
  const desktop = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  await seed(desktop, fixture())
  if (await desktop.getByRole('dialog', { name: 'Invoice settings' }).count()) throw new Error('Settings opened by default')
  const paper = desktop.locator('.paper-shell .invoice-paper')
  const closedBox = await paper.boundingBox()
  if (!closedBox || Math.abs(closedBox.x + closedBox.width / 2 - 720) > 1) throw new Error(`Desktop paper is not centered: ${JSON.stringify(closedBox)}`)
  if (Math.abs(closedBox.width / closedBox.height - 210 / 297) > .01) throw new Error(`Desktop paper is not A4-proportioned: ${JSON.stringify(closedBox)}`)
  await openSettings(desktop)
  const openBox = await paper.boundingBox()
  const panel = await desktop.getByRole('dialog', { name: 'Invoice settings' }).boundingBox()
  if (!openBox || !panel || Math.abs(openBox.x - closedBox.x) > 1 || panel.x < openBox.x + openBox.width) throw new Error('Wide Settings shifted or overlapped the paper')
  await desktop.getByLabel('Tax rate', { exact: true }).fill('7.5')
  await desktop.screenshot({ path: join(artifacts, 'desktop-settings.png'), fullPage: true })
  const settingsPdf = join(artifacts, 'settings-open.pdf')
  await desktop.pdf({ path: settingsPdf, preferCSSPageSize: true })
  const settingsText = normalized(pdfText(settingsPdf))
  if (!settingsText.includes('Tax (7.5%)') || /WORKSPACE|Invoice defaults|Close settings/.test(settingsText)) throw new Error('Open Settings did not commit tax or leaked into PDF')
  await desktop.keyboard.press('Escape')
  const settingsTrigger = desktop.getByRole('button', { name: 'Settings', exact: true })
  if (!await settingsTrigger.evaluate(element => element === document.activeElement)) throw new Error('Settings did not restore trigger focus')
  const outline = await settingsTrigger.evaluate(element => getComputedStyle(element).outlineStyle)
  if (outline === 'none') throw new Error('Settings trigger has no visible keyboard focus')
  await desktop.close()

  const tablet = await browser.newPage({ viewport: { width: 1024, height: 900 } })
  await seed(tablet, fixture())
  await openSettings(tablet)
  if (!await tablet.getByRole('button', { name: 'Dismiss settings overlay' }).isVisible()) throw new Error('Tablet Settings is not an overlay drawer')
  await tablet.keyboard.press('Escape')
  await tablet.close()

  for (const width of [390, 320]) {
    const mobile = await browser.newPage({ viewport: { width, height: 844 } })
    await seed(mobile, fixture())
    const dimensions = await mobile.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: innerWidth }))
    if (dimensions.scroll > dimensions.viewport) {
      const offenders = await mobile.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')].map(element => ({ element, rect: element.getBoundingClientRect() })).filter(({ rect }) => rect.right > innerWidth + 1 || rect.left < -1).slice(0, 12).map(({ element, rect }) => ({ tag: element.tagName, class: element.className, text: element.textContent?.slice(0, 60), left: rect.left, right: rect.right, width: rect.width })))
      throw new Error(`Horizontal overflow at ${width}px: ${JSON.stringify({ dimensions, offenders })}`)
    }
    const shortTarget = await mobile.locator('.paper-field:visible').evaluateAll(elements => elements.some(element => element.getBoundingClientRect().height < 44))
    if (shortTarget) throw new Error(`Paper field target below 44px at ${width}px`)
    await openSettings(mobile)
    const sheet = await mobile.getByRole('dialog', { name: 'Invoice settings' }).boundingBox()
    if (!sheet || Math.abs(sheet.y + sheet.height - 844) > 2) throw new Error(`Settings is not a bottom sheet at ${width}px`)
    const shortInput = await mobile.locator('.settings-panel input, .settings-panel select, .settings-panel button').evaluateAll(elements => elements.some(element => element.getBoundingClientRect().height < 44))
    if (shortInput) throw new Error(`Settings target below 44px at ${width}px`)
    await mobile.screenshot({ path: join(artifacts, `mobile-${width}-settings.png`), fullPage: true })
    await mobile.close()
  }
  console.log('centered A4, wide/tablet/mobile Settings, 320px targets, focus and clean open-settings PDF: OK')
}

async function checkResponsiveAccessibility(browser: Browser) {
  const failures: string[] = []
  async function check(name: string, run: () => Promise<void>) {
    try { await run() } catch (error) { failures.push(`${name}: ${error instanceof Error ? error.message : String(error)}`) }
  }

  await check('320px Settings keyboard containment', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 844 } })
    try {
      await seed(page, fixture())
      await openSettings(page)
      const panel = page.getByRole('dialog', { name: 'Invoice settings' })
      if (!await panel.evaluate(element => element === document.activeElement)) throw new Error('Settings did not receive initial focus')
      await page.keyboard.press('Shift+Tab')
      if (!await panel.evaluate(element => element.contains(document.activeElement))) throw new Error(`Shift+Tab escaped to ${await page.evaluate(() => document.activeElement?.textContent?.trim().slice(0, 40))}`)
      await page.keyboard.press('Escape')
      if (await panel.count()) throw new Error('Escape did not close Settings after backward tab')
      if (!await page.getByRole('button', { name: 'Settings', exact: true }).evaluate(element => element === document.activeElement)) throw new Error('Close did not restore Settings trigger focus')
    } finally { await page.close() }
  })

  await check('responsive Settings modality and edit preservation', async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    try {
      await seed(page, fixture())
      await openSettings(page)
      const panel = page.getByRole('dialog', { name: 'Invoice settings' })
      if (await panel.getAttribute('aria-modal')) throw new Error('Wide Settings unexpectedly became modal')
      await page.getByLabel('Tax rate', { exact: true }).fill('1..5')
      await page.getByRole('button', { name: /^Edit Notes/ }).evaluate((element: HTMLElement) => element.focus())
      await page.setViewportSize({ width: 1024, height: 900 })
      await page.waitForFunction(() => document.querySelector('#invoice-settings')?.contains(document.activeElement))
      if (await page.getByLabel('Tax rate', { exact: true }).inputValue() !== '1..5') throw new Error('Resize discarded the uncommitted tax edit')
      const paper = page.locator('.paper-shell')
      if (!await paper.evaluate((element: HTMLElement) => element.inert)) throw new Error('Overlay left the paper interactive')
      await page.getByRole('button', { name: /^Edit Notes/ }).evaluate((element: HTMLElement) => element.focus())
      if (!await panel.evaluate(element => element.contains(document.activeElement))) throw new Error('Programmatic focus escaped the overlay')
      await page.keyboard.press('Shift+Tab')
      if (!await panel.evaluate(element => element.contains(document.activeElement))) throw new Error('Backward tab escaped the resized overlay')
      await page.getByLabel('Tax rate', { exact: true }).focus()
      await page.keyboard.press('Tab')
      if (!await panel.evaluate(element => element.contains(document.activeElement))) throw new Error('Forward tab escaped the resized overlay')
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.waitForFunction(() => !document.querySelector<HTMLElement>('.paper-shell')?.inert && !document.querySelector('#invoice-settings')?.hasAttribute('aria-modal'))
      if (await panel.getAttribute('aria-modal') || await paper.evaluate((element: HTMLElement) => element.inert)) throw new Error('Growing the viewport left wide Settings modal')
      await page.getByRole('button', { name: /^Edit Notes/ }).evaluate((element: HTMLElement) => element.focus())
      if (!await page.getByRole('button', { name: /^Edit Notes/ }).evaluate(element => element === document.activeElement)) throw new Error('Wide Settings trapped paper focus')
      await page.setViewportSize({ width: 1024, height: 900 })
      await page.waitForFunction(() => document.querySelector('#invoice-settings')?.contains(document.activeElement))
      await page.keyboard.press('Escape')
      if (!await page.getByRole('button', { name: 'Settings', exact: true }).evaluate(element => element === document.activeElement)) throw new Error('Responsive overlay close did not restore trigger focus')
      if (await paper.evaluate((element: HTMLElement) => element.inert)) throw new Error('Close left the paper inert')
    } finally { await page.close() }
  })

  await check('sticky toolbar focus clearance and Backup bounds', async () => {
    const page = await browser.newPage({ viewport: { width: 1024, height: 500 } })
    try {
      await seed(page, fixture())
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.getByRole('button', { name: /^Edit Notes/ }).evaluate((element: HTMLElement) => element.focus({ preventScroll: true }))
      for (let tab = 0; tab < 12; tab++) {
        await page.keyboard.press('Shift+Tab')
        const clearance = await page.evaluate(() => {
          const focused = document.activeElement?.getBoundingClientRect()
          const toolbar = document.querySelector('.toolbar')?.getBoundingClientRect()
          return focused && toolbar ? { name: document.activeElement?.textContent?.trim(), top: focused.top, bottom: focused.bottom, toolbarBottom: toolbar.bottom, viewport: innerHeight } : null
        })
        if (!clearance || clearance.top < clearance.toolbarBottom || clearance.bottom > clearance.viewport) throw new Error(`Sticky toolbar obscured backward-tab focus: ${JSON.stringify(clearance)}`)
      }
      await page.setViewportSize({ width: 320, height: 844 })
      await openBackup(page)
      const menu = await page.locator('.backup-menu').boundingBox()
      if (!menu || menu.x < 0 || menu.x + menu.width > 320) throw new Error(`Open Backup menu overflowed at 320px: ${JSON.stringify(menu)}`)
    } finally { await page.close() }
  })

  if (failures.length) throw new Error(failures.join('\n'))
  console.log('responsive Settings containment/modality, sticky focus clearance, 320px Backup bounds: OK')
}

async function checkEditsAndStorage(browser: Browser) {
  const page = await browser.newPage()
  const twoRows = { ...fixture(), items: [fixture().items[0]!, { id: 'second', description: 'Second', quantity: '1', unitPrice: '1' }] }
  await seed(page, twoRows)
  await edit(page, 'Unit price', '1..5', 2)
  await page.getByRole('button', { name: 'Remove line 2', exact: true }).click()
  await page.evaluate(() => { window.print = () => { document.documentElement.dataset.printed = 'yes' } })
  await page.getByRole('button', { name: 'Print / Save PDF' }).click()
  await page.waitForFunction(() => document.documentElement.dataset.printed === 'yes')

  page.once('dialog', dialog => dialog.dismiss())
  await openSettings(page)
  await page.getByLabel('Currency', { exact: true }).selectOption('JPY')
  if (await page.getByLabel('Currency', { exact: true }).inputValue() !== 'USD') throw new Error('Rejected currency did not revert')
  await page.getByRole('button', { name: 'Close settings', exact: true }).click()
  const long = `seller-${'x'.repeat(5001)}`
  await edit(page, 'Seller contact', long)
  await page.waitForFunction(value => JSON.parse(localStorage.getItem('single-invoice:draft:v1')!).seller.contact === value, long)
  await page.reload()
  await page.getByRole('button', { name: /^Edit Seller contact/ }).click()
  if (await page.getByLabel('Seller contact', { exact: true }).inputValue() !== long) throw new Error('Long editor value did not round-trip')
  const downloadPromise = page.waitForEvent('download')
  await openBackup(page)
  await page.getByRole('button', { name: 'Export JSON' }).click()
  const backup = join(artifacts, 'backup.json')
  await (await downloadPromise).saveAs(backup)
  const clean = await browser.newContext({ acceptDownloads: true })
  const restored = await clean.newPage()
  await restored.goto(url)
  restored.once('dialog', dialog => dialog.accept())
  await openBackup(restored)
  await restored.getByLabel('Restore JSON backup').setInputFiles(backup)
  await waitSaved(restored, { invoiceNumber: 'EXACT-001' })
  await clean.close()
  await page.close()

  const denied = await browser.newContext()
  await denied.addInitScript(() => Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('Denied', 'SecurityError') } }))
  const blocked = await denied.newPage()
  await blocked.goto(url)
  await blocked.getByRole('alert').filter({ hasText: 'Browser storage is unavailable' }).waitFor()
  await edit(blocked, 'Invoice number', 'EDITABLE-WITHOUT-STORAGE')
  const blockedDownload = blocked.waitForEvent('download')
  await openBackup(blocked)
  await blocked.getByRole('button', { name: 'Export JSON' }).click()
  if (!(await blockedDownload).suggestedFilename().includes('EDITABLE-WITHOUT-STORAGE')) throw new Error('Blocked-storage draft was not exportable')
  await denied.close()
  console.log('deleted invalid row, rejected currency, long codec round-trip, backup restore, blocked storage: OK')
}

async function checkGeneration(browser: Browser) {
  const context = await browser.newContext()
  const first = await context.newPage()
  const second = await context.newPage()
  await seed(first, { ...fixture(), invoiceNumber: 'BASE' })
  await second.goto(url)
  await second.evaluate(() => {
    ;(window as unknown as { events: string[] }).events = []
    window.addEventListener('storage', event => { if (event.newValue) (window as unknown as { events: string[] }).events.push(JSON.parse(event.newValue).invoiceNumber) })
    const locked = new Promise<void>(resolve => { (window as unknown as { release: () => void }).release = resolve })
    void navigator.locks.request('single-invoice:draft-write', () => locked)
  })
  await delay(100)
  await edit(first, 'Invoice number', 'STALE-1')
  await edit(first, 'Invoice number', 'STALE-2')
  await second.evaluate(() => {
    const value = JSON.parse(localStorage.getItem('single-invoice:draft:v1')!)
    value.invoiceNumber = 'NEWER'
    localStorage.setItem('single-invoice:draft:v1', JSON.stringify(value))
  })
  await first.getByRole('button', { name: 'Reload saved draft', exact: true }).click()
  await second.evaluate(() => (window as unknown as { release: () => void }).release())
  await delay(300)
  const events = await second.evaluate(() => (window as unknown as { events: string[] }).events)
  if (events.includes('STALE-1') || events.includes('STALE-2')) throw new Error(`Queued stale snapshots published after reload: ${events}`)
  const current = await second.evaluate(() => JSON.parse(localStorage.getItem('single-invoice:draft:v1')!).invoiceNumber)
  if (current !== 'NEWER') throw new Error(`Adopted draft was overwritten: ${current}`)
  await edit(first, 'Invoice number', 'LEGITIMATE-AFTER-RELOAD')
  await waitSaved(first, { invoiceNumber: 'LEGITIMATE-AFTER-RELOAD' })
  await context.close()
  console.log('generation invalidation inside real Web Lock and legitimate post-reload save: OK')
}

async function checkMultipage(browser: Browser) {
  const page = await browser.newPage()
  const long = 'X'.repeat(300)
  const draft = { ...fixture(), invoiceNumber: 'PRINT-60', taxRate: '7.5', items: Array.from({ length: 60 }, (_, index) => ({
    id: `print-${index}`, description: index === 0 ? `ROW-001 ${long}` : `ROW-${String(index + 1).padStart(3, '0')} detailed professional services with a long wrapping description`,
    quantity: index === 0 ? '2' : '1', unitPrice: index === 0 ? '3' : '1',
  })) }
  await seed(page, draft)
  const path = join(artifacts, 'multipage.pdf')
  await page.pdf({ path, preferCSSPageSize: true })
  const pages = pageCount(path)
  if (pages < 2) throw new Error('Expected multipage invoice')
  const text = normalized(pdfText(path))
  for (let row = 1; row <= 60; row++) {
    const label = `ROW-${String(row).padStart(3, '0')}`
    if (text.split(label).length - 1 !== 1) throw new Error(`${label} missing or duplicated`)
  }
  for (const pair of ['Subtotal $65.00', '$4.88', 'Total $69.88']) if (!text.includes(pair)) throw new Error(`Missing exact totals pair: ${pair}`)
  if (text.includes('Total $65.00') || text.includes('Subtotal $69.88')) throw new Error('Wrong total attached to label')
  let totalsPage = 0
  for (let number = 1; number <= pages; number++) {
    const pageText = normalized(execFileSync('pdftotext', ['-f', String(number), '-l', String(number), '-layout', path, '-'], { encoding: 'utf8' }))
    if (!pageText.includes('Description') || !pageText.includes('Amount')) throw new Error(`Missing header on page ${number}`)
    if (/Print \/ Save PDF|Export JSON|New Invoice/.test(pageText)) throw new Error('Controls leaked into PDF')
    if (pageText.includes('Total $69.88')) {
      totalsPage = number
      if (!pageText.includes('Subtotal $65.00') || !pageText.includes('$4.88')) throw new Error('Totals split across pages')
    }
  }
  if (!totalsPage) throw new Error('No complete totals page')
  const firstPage = normalized(execFileSync('pdftotext', ['-f', '1', '-l', '1', '-layout', path, '-'], { encoding: 'utf8' }))
  if (!firstPage.includes('$6.00') || !firstPage.includes('ROW-001')) throw new Error('Unbroken description clipped row values')
  await page.close()
  console.log(`A4 ${pages}-page headers, 60 rows, exact grouped totals, 300-character wrapping: OK`)
}

try {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { if ((await fetch(url)).ok) break } catch { /* server is starting */ }
    await delay(50)
    if (attempt === 99) throw new Error('Owned Vite server did not start')
  }
  browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] })
  await checkExactAndScreen(browser)
  await checkWorkspace(browser)
  await checkResponsiveAccessibility(browser)
  await checkEditsAndStorage(browser)
  await checkGeneration(browser)
  await checkMultipage(browser)
  console.log(`Browser verification: OK\nArtifacts: ${artifacts}`)
} finally {
  await browser?.close()
  if (server.pid) process.kill(-server.pid, 'SIGTERM')
}
