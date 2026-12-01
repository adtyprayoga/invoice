# Single-Invoice Editor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Edit, save, restore, and print one invoice in the browser.

**Architecture:** A versioned `InvoiceDraft` owns committed inputs. The active editor owns raw input until it can apply it. Preview and print use the same calculation and paper view; printing requires a validated snapshot.

**Tech Stack:** Svelte 5, Vite, TypeScript, Bun, Vitest, Chromium, and Poppler.

**Spec:** [Single-invoice editor design](../specs/2026-12-01-invoice-editor-design.md)

## Global constraints

- Work in `~/workspace/invoice`; use `~/workspace/resume` as the reference for editing, recovery, and print behavior.
- Use scaled `bigint` arithmetic. Round each exact quantity × unit-price product half up to the currency's minor unit. Apply the single optional percentage to that subtotal and round tax half up once.
- Totals and print readiness are derived, never persisted.
- Use the browser's print dialog to save a PDF. There is no account, invoice history, automatic numbering, or separate issued-invoice record.
- Use invoice-specific storage keys. Reject unsupported schema versions and preserve unreadable stored data.

## Review focus

- An invalid active price must stop print instead of silently printing the last committed price. Task 1.
- A zero-minor-unit currency must round at the currency's scale, even with a fractional unit price. Task 1.
- A second tab must not restore its stale draft over an invoice saved by another tab. Task 2.
- A canceled or invalid import must leave the existing draft unchanged. Task 2.
- Page breaks must not drop or duplicate line items or detach totals from their labels. Task 3.

Landing order: **1 → 2 → 3**. Task 1 proves the complete basic flow. Task 2 uses the same document store for row editing and backup. Task 3 checks the expanded flow in real print output. Review the on-paper interaction and the replacement prompts before shipping.

## File map

| Files | Owns |
| --- | --- |
| `package.json`, `bun.lock`, `index.html`, `vite.config.ts`, `svelte.config.js`, `tsconfig.json`, `src/main.ts` | App entry point and checks, using the resume app's setup as reference |
| `src/lib/model/{draft,calculation,printable}.ts` | Draft encoding, arithmetic, and print readiness |
| `src/lib/storage/draft.ts`, `src/lib/io/json.ts` | Persistence, recovery, and file backup |
| `src/App.svelte`, `src/lib/state/editor.svelte.ts`, `src/components/{InvoicePaper,InvoiceEdit}.svelte` | App workflow, active edit, paper, and editor |
| `src/styles/print.css`, `scripts/verify-print.ts` | A4 output and real-browser verification |

### Task 1: Edit, restore, and print one line item

**Interfaces**

- `newDraft(): InvoiceDraft`, `parseDraft(input: unknown): Result<InvoiceDraft>` in `src/lib/model/draft.ts`. Use `Result<T> = { ok: true; value: T } | { ok: false; issues: readonly FieldIssue[] }`. A `FieldIssue` identifies a field or a line ID plus field.
- `calculateInvoice(draft: InvoiceDraft): InvoiceAmounts` in `src/lib/model/calculation.ts`. Return ordered `{ id: string; minor: bigint | null }` entries and `subtotal`, `tax`, and `total` as `bigint | null`.
- `preparePrint(draft: InvoiceDraft): Result<PrintableInvoice>` in `src/lib/model/printable.ts`. A `PrintableInvoice` contains a detached draft and complete amounts.
- `loadDraft(storage: Storage): LoadResult`, `saveDraft(storage: Storage, draft: InvoiceDraft, expectedRaw: string | null): Promise<SaveResult>` in `src/lib/storage/draft.ts`. Load distinguishes absent, loaded with the exact raw value, unreadable with raw data, and unavailable. Save returns the new raw value on success or a distinct conflict or failure result.

- [ ] Add the minimum app and Vitest setup. Use the resume app's Svelte/Vite integration; exclude its backend, analytics, and resume-specific dependencies.
- [ ] Add failing tests to `src/lib/model/invoice.test.ts` and `src/App.test.ts`. Pin these behaviors:
  ```ts
  expect(usdAmounts.lines.map(line => line.minor)).toEqual([101n, 101n])
  expect([usdAmounts.subtotal, usdAmounts.tax, usdAmounts.total]).toEqual([202n, 15n, 217n])
  expect(jpyAmounts.lines[0]?.minor).toBe(2n)
  expect(incompleteAmounts.total).toBeNull()
  expect(preparePrint(incompleteDraft).ok).toBe(false)
  expect(preparePrint(earlyDueDateDraft).ok).toBe(false)
  ```
  Use two USD rows of `3 × 0.335` and `7.5%` tax; use `1 × 1.5` in JPY. In the app test, enter a valid price, remount with the same storage, observe the restored total, then enter `1..5` and assert that the print driver was not called.
- [ ] Run `bun run test src/lib/model/invoice.test.ts src/App.test.ts`; confirm the new behaviors fail.
- [ ] Implement the model and connect it to the paper. Make each invoice field and one starting line editable. Use desktop on-paper editing and a mobile sheet. Save only committed inputs after hydration and keep the last successful raw value for the next save. Make print apply the active edit, check readiness, and render the validated amounts before requesting browser print.
- [ ] Run `bun run test` and `bun run build`. In Chromium, enter a printable invoice, reload, and save a PDF. The restored preview and the PDF must show the same total.
- [ ] Commit as `feat: edit and print a single invoice draft` once a repository exists.

### Task 2: Manage rows and back up the draft

**Interfaces**

- Consume `InvoiceDraft`, `parseDraft`, `newDraft`, and `calculateInvoice` from Task 1.
- `encodeDraft(draft: InvoiceDraft): string`, `decodeDraft(text: string): Result<InvoiceDraft>` in `src/lib/io/json.ts`. The backup and browser storage use the same versioned document representation.
- `addLine(): void`, `removeLine(id: string): void`, `replaceDraft(next: InvoiceDraft): void` in `src/lib/state/editor.svelte.ts`. Replacing the draft clears the prior active edit.

- [ ] Add failing tests to `src/App.test.ts` and `src/lib/storage/draft.test.ts`. An added row survives reload with its ID and position, and a removed row disappears from the calculated total. JSON round-trips only stored inputs. An unsupported version, invalid import, or canceled replacement leaves the saved draft unchanged. A malformed stored record remains available as raw data after startup. A tab that detects a newer saved value cannot overwrite it with an older in-memory draft.
- [ ] Run `bun run test src/App.test.ts src/lib/storage/draft.test.ts`; confirm the new behaviors fail.
- [ ] Implement row editing, JSON backup/restore, New Invoice, and recovery. Validate imports before asking for replacement. Listen for changes to the invoice's storage key from other tabs; pause autosave on a conflict and offer to reload the saved version or export the current work. Serialize competing writers with a same-origin Web Lock where supported and check for stale data inside the lock; on browsers without Web Locks, compare against the last seen stored value before writing and treat simultaneous saves as best-effort.
- [ ] Run `bun run test` and `bun run build`. In Chromium, open the editor in two tabs, change the draft in one, and verify that the other tab surfaces a conflict instead of replacing the newer copy. Download the backup and restore it in a clean profile.
- [ ] Commit as `feat: manage invoice lines and editable backups`.

### Task 3: Verify A4 pagination and native print

**Interfaces**

- Consume `preparePrint` and the `InvoicePaper` view. Expose `bun run verify:print` in `package.json`, backed by `scripts/verify-print.ts`.

- [ ] Add a Chromium print check using a fixture with 60 uniquely labeled rows, long descriptions, and a known total. Before the print styles are complete, the check must fail on repeated headers, missing or duplicated rows, split totals, visible app controls, or non-A4 output. Also check that an invalid active edit produces the diagnostic when printing through the browser instead of the app button.
- [ ] Run `bun run verify:print` with Chromium and Poppler installed and record the failing assertions.
- [ ] Complete `src/styles/print.css` and the native print handling. Set A4 size and margins using `@page`; remove screen zoom in print. Use a table header group that repeats and keep the totals block together. Render the same A4 document at desktop and mobile viewport widths.
- [ ] Run `bun run test`, `bun run build`, and `bun run verify:print`. `pdfinfo` must report A4; `pdftotext` must find each row label once, repeated headers, and the expected total with its labels on one page. Phone and desktop outputs must have the same invoice text.
- [ ] Commit as `test: verify multipage invoice print output`.
