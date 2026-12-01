# Single-invoice editor design

## Goal and scope

Create one invoice at a time in a browser-only editor. Edit on the A4 preview, keep one autosaved draft, export or restore an editable JSON backup, and use the browser's print dialog to save a PDF. There is no account, invoice history, automatic numbering, or separate issued-invoice record.

Start a separate Svelte 5, Vite, TypeScript, and Bun app in `~/workspace/invoice`. Port relevant UI and print patterns from `~/workspace/resume`. A full fork would bring along resume-specific section, locale, and edit-target logic. The separate app keeps the invoice model independent while reusing desktop popovers, mobile sheets, and print techniques.

## Draft and calculation

The versioned draft stores an invoice number, issue date, optional due date, currency, seller and client names and optional contact details and addresses, ordered line items with stable IDs, an optional invoice-wide tax rate, payment instructions, and notes. Each line stores a description, quantity, and unit price. Numbers are canonical decimal strings or `null` for a blank. Dates are ISO calendar date strings or `null`. Totals and print readiness are derived, never persisted.

Use scaled `bigint` arithmetic. Round each exact quantity × unit-price product half up to the currency's minor unit. Sum the rounded line amounts. Apply the single optional percentage to that subtotal and round tax half up once. Add subtotal and tax for the total. Unit prices exclude tax. No rate means zero tax. Do not display a grand total for an empty invoice or while a line is missing a calculable amount. Discounts, credit notes, and exchange rates are outside v1.

Initial implementation defaults: support IDR, USD, and JPY; default to IDR. Use two minor digits for IDR and USD, zero for JPY. A currency change does not exchange amounts; explain that before changing the currency on a priced draft. Allow up to 12 digits before the decimal and six after it, so fractional unit prices can be entered even for a currency with no fractional minor unit. Keep UI formatting separate from the decimal representation.

## Editing, saving, and printing

A saved draft may be incomplete. Valid persisted data has a supported schema and currency, unique row IDs, and well-formed field values where present. Unparseable input stays in the active editor with an error until corrected or canceled. A valid partial draft can still be saved or backed up. Keep raw stored data available for recovery when storage cannot be decoded; do not autosave over it during startup.

Print requires an invoice number, a valid issue date, seller and client names, and at least one complete line. Each line needs a nonblank description, quantity greater than zero, and a nonnegative unit price. The optional due date cannot precede the issue date. The optional tax rate must be between 0% and 100%. Print applies and validates the active edit before checking readiness. An invalid active edit must not cause an older value to print.

Render the preview and printable snapshot with the same paper component and amounts. Hide editor controls in print. Long invoices repeat table headers and keep the totals block together. Native browser print may still open its dialog; when the invoice is invalid, the print view shows a diagnostic instead of invoice content.

New Invoice and JSON import require confirmation before replacing the current draft. Parse and validate the incoming file before asking. Provide editable JSON export so a draft can be kept outside browser storage.
