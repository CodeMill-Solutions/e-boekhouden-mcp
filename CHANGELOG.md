# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- **`reload_credentials` no longer accepts a caller-supplied `path`.** It
  re-reads only the configured credentials file, requires a regular file under
  a 64 KiB cap, validates the JSON shape, and re-merges `EBOEKHOUDEN_API_TOKEN`
  the same way startup does. Invalid input leaves the in-memory map unchanged
  and returns a generic error without paths or file contents.
- List tools cap `maxItems` at 1000; `paginate()` clamps to the same ceiling.
  List tools accept `offset` and report `truncated` / `nextOffset` so rows past
  the first 1000 stay reachable. Completeness is inferred from page size, not
  from the API `count` field.
- Startup skips invalid credentials-file entries with a stderr warning and
  treats an oversized or unreadable file as a warning. `reload_credentials`
  stays strict and fails if the file disappears after it was loaded.
- Input caps follow the OpenAPI spec where it declares `maxLength`/`maxItems`
  (invoice `text` 35000, relation `note` 40000, items/rows 500). Fields with
  no spec limit keep a generous cap.
- Sale and mutation VAT enums include the Belgian codes from the API
  documentation (`BE_21_VERK`, `BE_6_VERK`, `BE_IC_VERK`, …).
- Raw API error bodies are no longer copied into tool errors (HTTP status and
  structured `code`/`message` are kept).
- `create_sales_invoice` `vatCode` is limited to sale VAT codes. Write and
  filter strings, invoice line arrays, and free-text fields have length caps.

### Added

- `npm test` (`node:test` via `tsx`) covering credentials reload, `maxItems`,
  and error redaction. CI runs lint, tests, and the existing stdio initialize
  check.
- Patch/minor dependency updates: `@modelcontextprotocol/sdk` 1.32.3, `axios`
  1.23.0, `prettier` 3.10.3, `tsx` 4.23.18, `typescript` 7.1.2, `@types/node`
  22.20.8. Transitive `hono` is at least 4.13.26.

## [1.3.0] - 2026-12-08

### Added

- **`create_sales_mutation`** — book a sales invoice made outside e-Boekhouden
  (e.g. in Milo) as a *Factuur verstuurd* mutation (type 2) via POST
  /v1/mutation, the mirror of `create_purchase_mutation`. For administrations
  without the invoicing module, where `create_sales_invoice` cannot be used. The
  booking is an open post that `create_payment` (`direction: "received"`)
  settles. The debtor `ledgerId` is optional (`EBOEKHOUDEN_DEBTOR_LEDGER_ID`,
  else the single DEB ledger); `termOfPayment` comes from the relation, else 14
  days, reported as `termOfPaymentSource`. Rows accept **sale** VAT codes only
  (MUT_111). With writes enabled, every call — dry-run included — refuses an
  invoice number already booked as a sales invoice, a non-DEB counter-account and
  FIN/CRED/DEB row ledgers (MUT_106) before anything is sent.
  Gated behind `EBOEKHOUDEN_ALLOW_WRITES`; dry-run unless `confirm: true`.

### Changed

- `create_ledger`'s DEB warning names `create_sales_mutation` as well, since it
  relies on the same single-DEB-ledger resolution.
- Concurrent requests on a cold or expired session now share one
  `POST /v1/session` instead of each starting their own, and a 401 only evicts
  the token that failed. `invalidateSession` drops the in-flight start too, so a
  caller arriving after an eviction does not join a start that began before it.
- `create_sales_invoice` now reads `EBOEKHOUDEN_INVOICE_TEMPLATE_ID`,
  `EBOEKHOUDEN_REVENUE_LEDGER_ID`, `EBOEKHOUDEN_DEFAULT_UNIT_ID` and
  `EBOEKHOUDEN_DEBTOR_LEDGER_ID` for the **default administration only**, as
  `create_sales_mutation` already did. Each is one global value, so it cannot
  belong to a second administration; such a call now needs the ids passed
  explicitly instead of silently booking against another administration's ledger.
- Dependencies updated to a vulnerability-free set (`npm audit`: 0 findings,
  was 12): `@modelcontextprotocol/sdk` 1.29 → 1.32, `axios` 1.16 → 1.22,
  `dotenv` 16 → 18, `zod` 3.25 → 4.6, and for development `typescript` 5.9 → 7.0,
  `prettier` 3.8 → 3.10, `tsx` 4.22 → 4.23, `@types/node` 22.19 → 22.20.
  TypeScript 7 no longer picks up `@types/node` implicitly, so `tsconfig.json`
  declares `"types": ["node"]`.
- Dependabot keeps npm and GitHub Actions dependencies up to date weekly, with
  minor and patch updates grouped into one pull request.
- CI builds the package on Node 20, 22 and 24 for every pull request and push to
  `main`, and starts the built server over stdio to check that it answers. The
  npm publish workflow now uses trusted publishing (GitHub Actions OIDC) instead
  of an `NPM_TOKEN` secret, which also gives the package provenance attestations.

## [1.2.0] - 2026-10-30

### Added

- **`create_money_received`** — book money received into a bank/cash account
  (Geld ontvangen, type 5) via POST /v1/mutation. The mirror of
  `create_money_spent`: for income without a sales invoice, or the receiving leg
  of an internal transfer between your own accounts (book both legs over a
  suspense/kruisposten account so it nets to zero). Gated behind
  `EBOEKHOUDEN_ALLOW_WRITES`; dry-run unless `confirm: true`.

### Changed

- **Mutation rows validate `vatCode` against the API's enum** — the sixteen codes
  POST /v1/mutation accepts — instead of any string, so a typo fails at input
  time rather than with a 400 after `confirm: true`. Row descriptions now also
  state that a row ledger may not be FIN/CRED/DEB (MUT_106) and which VAT-code
  family a mutation type is expected to want (MUT_110/MUT_111). That last part is
  **inferred** from the error wording — the spec defines MUT_110 as "VAT code must
  be of type purchase" and MUT_111 as "VAT code must be of type sale", but never
  ties either to a mutation type — so the hints say "expected to fail" rather than
  stating it as documented behaviour.
- **`create_money_received` documents how to book a supplier refund with VAT**:
  the row goes on the original expense ledger so the cost reverses, and the VAT
  lands in the output-VAT box rather than reducing input VAT. Net payable is
  unchanged; the presentation differs, which is an accountant's call.
- **`create_ledger`'s DEB/CRED warning is category-specific** — a new CRED ledger
  only affects `create_payment` (direction `"sent"`); the earlier wording also
  named `create_sales_invoice`, which never resolves a CRED ledger.
- `.env.example` documents `EBOEKHOUDEN_DEBTOR_LEDGER_ID`.

## [1.1.0] - 2026-08-24

### Added

- **`create_ledger`** — create a general-ledger account (grootboekrekening) via
  POST /v1/ledger. Requires `code` + `description`. `category` is limited to the
  five values the API accepts on create (`BAL`, `VW`, `FIN`, `DEB`, `CRED`) and
  defaults to `VW`, with `categorySource` in the response so the default is never
  silent; `group` must be an existing ledger group (`LEDG_012`). Creating a second
  `DEB`/`CRED` ledger warns that it breaks the counter-account auto-resolution in
  `create_payment` / `create_sales_invoice`. Gated behind
  `EBOEKHOUDEN_ALLOW_WRITES`; dry-run unless `confirm: true`. The API returns only
  the new id — read the record back with `get_ledger`. Ledgers can be corrected
  through `PATCH /v1/ledger/{id}` (not wrapped as a tool yet — use the web UI);
  there is no `DELETE` endpoint, so a ledger cannot be removed via the API.

### Changed

- **Write responses report the target administration.** Every gated write tool
  echoes `administration` in its blocked, dry-run and confirmed responses, so a
  preview shows *where* the write would land instead of only what it would send.

## [1.0.0] - 2026-06-16

First stable release. The read tools plus the gated write suite
(`create_purchase_mutation`, `create_payment`, `create_money_spent`,
`create_sales_invoice`, `create_relation`) are considered production-ready and
the tool interfaces stable.

### Added

- **`create_payment` `direction`** — `"received"` registers a payment received on
  a SALES invoice (type 3, Factuurbetaling ontvangen, books against the debtor
  account); `"sent"` (default) keeps the existing purchase-invoice behaviour
  (type 4). The counter account is auto-resolved from the single CRED/DEB ledger.
- **`create_sales_invoice` processing** — the invoice is now processed into the
  accounting by default (the "Factuur direct verwerken in de boekhouding"
  option) by sending a `mutation` object with the debtor ledger, so it is
  journaled and becomes an open post. New `process: false` creates a concept
  invoice; the debtor ledger is auto-resolved or set via `debtorLedgerId` /
  `EBOEKHOUDEN_DEBTOR_LEDGER_ID`.

### Changed

- `create_payment`: the optional `creditorLedgerId` parameter is renamed to
  `contraLedgerId` (creditor for `sent`, debtor for `received`).

## [0.3.0] - 2026-06-09

Adds a set of human-in-the-loop **write tools**. Every write tool is disabled
unless `EBOEKHOUDEN_ALLOW_WRITES` is truthy, and runs as a dry-run until called
with `confirm: true`.

### Added

- **`create_relation`** — create a supplier/customer (POST /v1/relation).
- **`create_payment`** — register a payment against a purchase invoice (mark it
  paid) as a type 4 mutation; links by `invoiceNumber` + `relationId` on the row.
- **`create_money_spent`** — book an expense paid directly, without a purchase
  invoice (type 6, *Geld uitgegeven*).
- **`create_sales_invoice`** — create a sales invoice (POST /v1/invoice). The
  administration-specific `templateId` and revenue ledger are supplied per call
  or via `EBOEKHOUDEN_INVOICE_TEMPLATE_ID`, `EBOEKHOUDEN_REVENUE_LEDGER_ID` and
  `EBOEKHOUDEN_DEFAULT_UNIT_ID`.

### Changed

- Shared write helpers (`write-helpers.ts`): a single `gatedWrite` applies the
  env gate + dry-run/confirm guards across all write tools; shared
  `resolveTermOfPayment` and ledger-resolution helpers.

## [0.2.0] - 2026-06-08

### Added

- **`create_purchase_mutation`** — the first write tool: book a purchase invoice
  (inkoopfactuur) as a type 1 mutation, behind the `EBOEKHOUDEN_ALLOW_WRITES`
  env gate with dry-run/confirm. Auto-fills `termOfPayment` from the relation
  (with a `termOfPaymentDefault` fallback), reported as `termOfPaymentSource`.

## [0.1.0] - 2026-06-01

Initial read-only release built on the e-Boekhouden REST API
(`api.e-boekhouden.nl`, OpenAPI v1).

### Added

- **REST client** (`EboekhoudenClient`) with API-token → session-token
  exchange, per-administration session caching with automatic renewal,
  `limit`/`offset` pagination, and 401 retry.
- **Multi-administration support** via a `label → { apiToken, source }`
  credentials file (`~/.e-boekhouden/credentials.json`), with a single-token
  environment fallback.
- **Auth tools**: `whoami`, `reload_credentials`.
- **Administration tools**: `list_administrations`, `get_linked_administrations`.
- **Ledger tools**: `get_ledgers`, `get_ledger`, `get_ledger_balances`,
  `get_ledger_balance`.
- **Relation tools**: `get_relations`, `get_relation`.
- **Mutation tools**: `get_mutations`, `get_mutation`,
  `get_outstanding_invoices`.
- **Invoice tools**: `get_invoices`, `get_invoice`.
- **Master-data tools**: `get_products`, `get_product_groups`,
  `get_cost_centers`, `get_units`.
- Standalone probe scripts: `npm run whoami`, `npm run list-administrations`.

[Unreleased]: https://github.com/CodeMill-Solutions/e-boekhouden-mcp/compare/v1.3.0...HEAD
[1.3.0]: https://github.com/CodeMill-Solutions/e-boekhouden-mcp/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/CodeMill-Solutions/e-boekhouden-mcp/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/CodeMill-Solutions/e-boekhouden-mcp/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/CodeMill-Solutions/e-boekhouden-mcp/compare/v0.3.0...v1.0.0
[0.3.0]: https://github.com/CodeMill-Solutions/e-boekhouden-mcp/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/CodeMill-Solutions/e-boekhouden-mcp/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/CodeMill-Solutions/e-boekhouden-mcp/releases/tag/v0.1.0
