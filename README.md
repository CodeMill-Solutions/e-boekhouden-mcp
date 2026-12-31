# e-Boekhouden MCP

[![npm](https://img.shields.io/npm/v/@codemill-solutions/e-boekhouden-mcp)](https://www.npmjs.com/package/@codemill-solutions/e-boekhouden-mcp)

A [Model Context Protocol](https://modelcontextprotocol.io) server for the
[e-Boekhouden](https://www.e-boekhouden.nl) **REST API**. It lets MCP clients read your bookkeeping data — administrations, ledgers,
relations, mutations, invoices and master data — through a small set of typed
tools, and book purchase invoices, payments, expenses, sales invoices, relations
and ledger accounts behind explicit safety guards.

> Built on the modern REST API (`api.e-boekhouden.nl`, OpenAPI v1), **not** the
> legacy SOAP API. All tools are **read-only by default**; every write tool stays
> disabled unless you opt in with `EBOEKHOUDEN_ALLOW_WRITES=true`, and even then
> runs as a dry-run until you pass `confirm: true`.

---

## How it works

e-Boekhouden's REST auth is refreshingly simple:

1. You create a secret **API token** in your administration
   (*Beheer → Instellingen → API/SOAP*).
2. The server exchanges that token for a short-lived **session token**
   (`POST /v1/session`) and caches it, renewing automatically before it
   expires.
3. Every business call sends `Authorization: Bearer <session-token>`.

An API token belongs to one administration, so the token *is* the
administration selector. To serve several administrations, give each one a
label in a credentials file (see below).

---

## Installation

```bash
npm install -g @codemill-solutions/e-boekhouden-mcp
```

Or run it straight from a clone:

```bash
git clone https://github.com/CodeMill-Solutions/e-boekhouden-mcp.git
cd e-boekhouden-mcp
npm install
npm run build
```

### Requirements

- Node.js 20+
- An e-Boekhouden account with an API token

---

## Setup

### 1. Configure credentials

**Single administration (env vars)** — copy `.env.example` to `.env`:

```dotenv
EBOEKHOUDEN_API_TOKEN=your-secret-api-token
EBOEKHOUDEN_ADMINISTRATION=demo        # optional label (defaults to "default")
EBOEKHOUDEN_SOURCE=codemill            # max 10 chars, optional
```

**Multiple administrations (credentials file)** — create
`~/.e-boekhouden/credentials.json`:

```json
{
  "demo":        { "apiToken": "token-for-demo", "source": "codemill" },
  "acme-bv":     { "apiToken": "token-for-acme", "source": "codemill" }
}
```

Path precedence: `EBOEKHOUDEN_CREDENTIALS_FILE` →
`~/.e-boekhouden/credentials.json` → `./credentials.json`. The label (`demo`,
`acme-bv`, …) is what you pass as the optional `administration` argument to any
tool; omit it to use the default (`EBOEKHOUDEN_ADMINISTRATION`).

### 2. Verify the connection

```bash
npm run whoami                 # starts a session + lists administrations
npm run list-administrations   # raw GET /v1/administration
```

If `whoami` returns your administration(s), you're ready.

### 3. Connect from an MCP client

```json
{
  "mcpServers": {
    "e-boekhouden": {
      "command": "node",
      "args": ["/absolute/path/to/e-boekhouden-mcp/dist/index.js"],
      "env": {
        "EBOEKHOUDEN_API_TOKEN": "your-secret-api-token",
        "EBOEKHOUDEN_ADMINISTRATION": "demo"
      }
    }
  }
}
```

---

## Multi-administration support

- Credentials live in a JSON file (`label → { apiToken, source }`); the default
  administration can also come from env vars as a local-dev fallback.
- Every tool accepts an optional `administration` argument selecting which
  token to use.
- Session tokens are cached per administration and renewed automatically.
- `reload_credentials` re-reads the **configured** credentials file at runtime
  without restarting the server; sessions for changed/removed administrations
  are invalidated, others stay warm. The tool no longer accepts a `path`
  argument: the file is always the same one chosen at startup
  (`EBOEKHOUDEN_CREDENTIALS_FILE` → `~/.e-boekhouden/credentials.json` →
  `./credentials.json`). `EBOEKHOUDEN_API_TOKEN` is re-merged exactly as at
  startup. Invalid or unreadable input leaves the current credentials
  unchanged and returns a generic error (no path or file contents). At
  startup, invalid file entries are skipped with a warning; an oversized or
  unreadable file is a warning and the server still starts with the env token
  if present. Reload stays strict and fails if the credentials file disappears
  after it was loaded.

---

## Available tools (27)

### Auth & setup
| Tool | Description |
|---|---|
| `whoami` | Validate auth: start a session + list accessible administrations. |
| `reload_credentials` | Reload the credentials file at runtime; returns an added/updated/removed diff. |

### Administrations
| Tool | Description |
|---|---|
| `list_administrations` | Administrations the token can access. *(accountant tokens only)* |
| `get_linked_administrations` | Administrations linked to the current one. *(accountant tokens only)* |

> A regular single-administration token cannot call the administration
> endpoints (the API returns `EP_001`). `whoami` reports which kind of token you
> have.

### Ledgers (grootboek)
| Tool | Description |
|---|---|
| `get_ledgers` | List GL accounts (filter by code/category). |
| `get_ledger` | Single GL account by id. |
| `get_ledger_balances` | Balances across accounts for a period. |
| `get_ledger_balance` | Balance of a single account. |
| `create_ledger` | **Write.** Create a GL account (code + description; `category` is one of `BAL`/`VW`/`FIN`/`DEB`/`CRED`, default `VW`). Gated behind `EBOEKHOUDEN_ALLOW_WRITES`; dry-run unless `confirm: true`. See [Creating ledger accounts](#creating-ledger-accounts). |

### Relations (relaties)
| Tool | Description |
|---|---|
| `get_relations` | List customers/suppliers (filter by code, type, name, …). |
| `get_relation` | Single relation by id. |
| `create_relation` | **Write.** Create a relation (supplier/customer). Gated behind `EBOEKHOUDEN_ALLOW_WRITES`; dry-run unless `confirm: true`. See [Writing data](#writing-data). |

### Mutations (mutaties / boekingen)
| Tool | Description |
|---|---|
| `get_mutations` | List bookkeeping entries (filter by type, invoiceNumber, …). |
| `get_mutation` | Single mutation with booking lines. |
| `get_outstanding_invoices` | Outstanding invoices (openstaande posten); requires `credDeb` = `D` (receivables) or `C` (payables). |
| `create_purchase_mutation` | **Write.** Create a purchase invoice (inkoopfactuur). Gated behind `EBOEKHOUDEN_ALLOW_WRITES`; dry-run unless `confirm: true`. See [Writing data](#writing-data). |
| `create_sales_mutation` | **Write.** Book a sales invoice made outside e-Boekhouden (e.g. in Milo) as a *Factuur verstuurd* mutation (type 2) — no invoicing module needed. Gated behind `EBOEKHOUDEN_ALLOW_WRITES`; dry-run unless `confirm: true`. See [Booking sales invoices from another system](#booking-sales-invoices-from-another-system). |
| `create_payment` | **Write.** Register a payment against an invoice — purchase (sent, type 4) or sales (`direction: "received"`, type 3). Gated behind `EBOEKHOUDEN_ALLOW_WRITES`; dry-run unless `confirm: true`. See [Writing data](#writing-data). |
| `create_money_spent` | **Write.** Book money spent directly from a bank/cash account (Geld uitgegeven, type 6) — expenses without a purchase invoice. Gated; dry-run unless `confirm: true`. See [Writing data](#writing-data). |
| `create_money_received` | **Write.** Book money received into a bank/cash account (Geld ontvangen, type 5) — the mirror of `create_money_spent`, for income without a sales invoice or the receiving leg of an internal transfer. Gated; dry-run unless `confirm: true`. See [Writing data](#writing-data). |

### Invoices (verkoopfacturen)
| Tool | Description |
|---|---|
| `get_invoices` | List sales invoices. |
| `get_invoice` | Single sales invoice with lines. |
| `create_sales_invoice` | **Write.** Create a sales invoice (verkoopfactuur, POST /v1/invoice). Gated behind `EBOEKHOUDEN_ALLOW_WRITES`; dry-run unless `confirm: true`. See [Writing data](#writing-data). |

### Master data
| Tool | Description |
|---|---|
| `get_products` | Products/articles. |
| `get_product_groups` | Product groups. |
| `get_cost_centers` | Cost centers (kostenplaatsen). |
| `get_units` | Units of measure. |

List tools are auto-paginated and accept `maxItems` (default 1000, maximum
1000) plus `offset` (default 0). When more rows exist, the response includes
`truncated: true` and `nextOffset` for the following call.

---

## Writing data

The server is read-only out of the box. The write tools —
`create_purchase_mutation` (purchase invoice / inkoopfactuur, `type: 1`),
`create_sales_mutation` (sales invoice made elsewhere, *Factuur verstuurd*, `type: 2`),
`create_payment` (payment against a purchase or sales invoice, `type: 4` / `type: 3`),
`create_money_spent` (expense paid directly, *Geld uitgegeven*, `type: 6`),
`create_money_received` (income without an invoice, *Geld ontvangen*, `type: 5`),
`create_sales_invoice` (verkoopfactuur via the invoicing module),
`create_relation` (supplier/customer) and `create_ledger` (grootboekrekening) —
are each protected by two independent guards:

1. **Environment gate** — writes are refused unless `EBOEKHOUDEN_ALLOW_WRITES`
   is set to a truthy value (`true`/`1`/`yes`/`on`). When unset, the tool is
   still listed (so agents can discover it) but every call returns
   `blocked: true` together with the planned request body it *would* have sent
   (`plannedMutation`, `plannedPayment`/`plannedReceipt`, `plannedInvoice`,
   `plannedRelation` or `plannedLedger`, depending on the tool).
2. **Dry-run by default** — even with writes enabled, a call only books when
   `confirm: true` is passed. Otherwise it returns `dryRun: true` and the
   planned body for review.

Every write response — blocked, dry-run and confirmed alike — also reports the
`administration` the call targets (the explicit label, or the configured
default), so a preview shows *where* the write would land.

Enable writes in your client config:

```json
{
  "mcpServers": {
    "e-boekhouden": {
      "command": "node",
      "args": ["/absolute/path/to/e-boekhouden-mcp/dist/index.js"],
      "env": {
        "EBOEKHOUDEN_API_TOKEN": "your-secret-api-token",
        "EBOEKHOUDEN_ADMINISTRATION": "demo",
        "EBOEKHOUDEN_ALLOW_WRITES": "true"
      }
    }
  }
}
```

> All `env` values must be **strings** — use `"true"`, not `true`.

### Booking model

- Top-level `ledgerId` is the **creditor counter-account** (category `CRED`,
  e.g. *Crediteuren*).
- Each `rows[]` entry is a **cost line** with a purchase VAT code
  (`HOOG_INK_21`, `LAAG_INK_9`, `VERL_INK`, `BU_EU_INK`, `GEEN`, …).
- `inExVat` (`IN`/`EX`) says whether row `amount`s include VAT; the API then
  computes the VAT amount.
- Invoice numbers are unique per relation — a duplicate yields `MUT_019` /
  `MUT_020`.

### Payment term

If you omit `termOfPayment`, the tool resolves it automatically: it reads the
term configured on the relation, then falls back to a caller-supplied
`termOfPaymentDefault`, then to e-Boekhouden's own default. The chosen source is
reported as `termOfPaymentSource` (`explicit` / `relation` / `default` /
`eboekhouden-default`). Note: the relation read endpoint omits the field when it
is empty, so an unset term falls through to the next fallback.

### Example (dry-run)

```jsonc
// create_purchase_mutation
{
  "relationId": 40994969,
  "invoiceNumber": "68130134",
  "date": "2026-05-28",
  "ledgerId": 22206459,            // Crediteuren (CRED)
  "inExVat": "IN",
  "rows": [
    { "ledgerId": 22206483, "vatCode": "HOOG_INK_21", "amount": 29.04, "description": "Boekhoudpakket" }
  ]
  // no "confirm" → returns the planned mutation without booking
}
```

Add `"confirm": true` to actually book; the response then returns
`written: true` and the new mutation `id`.

### Registering payments

`create_payment` marks an invoice paid. `direction: "sent"` (default) pays a
**purchase** invoice (`type: 4`, *Factuurbetaling verstuurd*, books against the
creditor account); `direction: "received"` registers a payment received on a
**sales** invoice (`type: 3`, *Factuurbetaling ontvangen*, books against the
debtor account). It links to the outstanding invoice the same way the web UI's
"open post" row does — by `invoiceNumber` + `relationId` + amount:

- Top-level `ledgerId` (here `bankLedgerId`) is the **bank account** (category
  `FIN`, e.g. `1010`). It's required — an administration usually has several FIN
  accounts (Kas + bank).
- The single row books against the counter account: **creditor** (`CRED`) for
  `sent`, **debtor** (`DEB`) for `received`. Auto-resolved when `contraLedgerId`
  is omitted.
- The linking `invoiceNumber` and `relationId` are placed **on the row** (not
  only at the mutation level) — the API returns `MUT_120` / `MUT_112` otherwise.
- `amount` is the full paid total; `inExVat` is `EX`; VAT code `GEEN`.

```jsonc
// create_payment
{
  "relationId": 71254172,
  "invoiceNumber": "2026142893",
  "amount": 11.69,
  "date": "2026-06-01",
  "bankLedgerId": 22206452   // 1010 Bank
  // no "confirm" → returns the planned payment without booking
}
```

Note: mutations cannot be edited or deleted via the API (no `PATCH`/`DELETE` on
`/v1/mutation`); corrections are made in the e-Boekhouden web UI.

### Sales invoices

`create_sales_invoice` posts to the invoicing module (`POST /v1/invoice`).
`invoiceNumber` is optional — e-Boekhouden assigns the next number when omitted.
`termOfPayment` is taken from the relation when omitted (then 14 days), reported
as `termOfPaymentSource`.

The invoicing module requires a `templateId` (invoice layout) and each line
needs a revenue ledger; both are **administration-specific**, so this package
ships no defaults. Supply them per call, or configure environment defaults:

```dotenv
EBOEKHOUDEN_INVOICE_TEMPLATE_ID=752296   # your invoice template id
EBOEKHOUDEN_REVENUE_LEDGER_ID=22206462   # e.g. 8000 Omzet
EBOEKHOUDEN_DEFAULT_UNIT_ID=3214082      # optional, e.g. "stuk"
EBOEKHOUDEN_DEBTOR_LEDGER_ID=22206453    # optional, e.g. 1300 Debiteuren
```

A call that omits a required id without a configured default fails with a clear
error telling you which id to supply. Find the ids via `get_invoice(s)` (template),
`get_ledgers` (revenue/debtor) and `get_units`. Each of these is one global
value, so it applies to the **default administration only**: a call that passes
`administration` ignores them and needs the ids explicitly.

By default the invoice is **processed into the accounting** (the "Factuur direct
verwerken in de boekhouding" option): a `mutation` object with the debtor ledger
is sent so the invoice is journaled and becomes an open post. Without it the
invoice stays a concept (not journaled, no open post). The debtor ledger is
auto-resolved from the single `DEB` ledger, or set via `debtorLedgerId` /
`EBOEKHOUDEN_DEBTOR_LEDGER_ID`. Pass `process: false` for a concept invoice.

### Booking sales invoices from another system

When you invoice outside e-Boekhouden — in Milo, say, or after cancelling the
invoicing module — `create_sales_invoice` no longer applies: it creates the
invoice *in* that module. `create_sales_mutation` instead records an invoice you
have already issued as a bookkeeping entry of type 2 (*Factuur verstuurd*), the
mirror of `create_purchase_mutation`. It becomes an open post that
`create_payment` with `direction: "received"` settles by `invoiceNumber` +
`relationId`, and shows up in `get_outstanding_invoices` with `credDeb: "D"`.

- Top-level `ledgerId` is the **debtor account** (category `DEB`). Omit it to
  use `EBOEKHOUDEN_DEBTOR_LEDGER_ID` (applied to the default administration
  only), else the single `DEB` ledger.
- Each row is a **revenue line** (e.g. 8000 Omzet) with a **sale** VAT code
  (`HOOG_VERK_21`, `LAAG_VERK_9`, `VERL_VERK`, `BU_EU_VERK`, `GEEN`, …).
  Purchase codes are refused at input; the API would answer them with `MUT_111`.
  `BI_EU_VERK` (intra-EU goods, 0%) is accepted too, but unverified: the spec's
  VAT table types it as a purchase code, most likely a documentation error.
- With writes enabled, every call — the dry-run too — first checks that the
  invoice number is not already booked as a sales invoice and that the ledgers
  have the right category (debtor account `DEB`; rows never `FIN`/`CRED`/`DEB`,
  `MUT_106`), and refuses with a clear error instead of booking.
- `termOfPayment` comes from the relation when omitted (then 14 days), reported
  as `termOfPaymentSource`.

```jsonc
// create_sales_mutation
{
  "relationId": 12345678,
  "invoiceNumber": "F00042",       // the number as issued in Milo
  "date": "2026-12-01",
  "inExVat": "EX",
  "rows": [
    { "ledgerId": 22206462, "vatCode": "HOOG_VERK_21", "amount": 100.00, "description": "Consultancy" }
  ]
  // no "ledgerId" → debtor account resolved; no "confirm" → dry-run
}
```

### Creating ledger accounts

`create_ledger` posts to `POST /v1/ledger` — useful when a cost account you need
does not exist yet (a new expense category, a new balance account).

- `code` (max 10) must be free: an existing ledger code yields `LEDG_013`, and a
  code already used as a *group* code yields `LEDG_017`. `description` max 100.
- `category` accepts only **`BAL`** (balance sheet), **`VW`** (profit & loss),
  **`FIN`** (bank/cash), **`DEB`** (debtors) and **`CRED`** (creditors). The VAT
  categories `get_ledgers` also returns (`AF6`, `AF19`, `AFOVERIG`, `VOOR`,
  `BTWRC`, `AF`) are read-only and rejected on create (`LEDG_018`). Omitted it
  defaults to `VW`; the response reports `categorySource` so the default is
  never silent.
- `group` (max 50) must be an **existing** ledger group — an unknown group fails
  with `LEDG_012`.
- Adding a second `DEB` or `CRED` ledger breaks the single-ledger auto-resolution
  used by `create_payment`, `create_sales_invoice` and `create_sales_mutation`;
  the tool warns about this up front, and those calls then need an explicit
  `contraLedgerId` / `debtorLedgerId` / `ledgerId` (or
  `EBOEKHOUDEN_DEBTOR_LEDGER_ID` for the two sales tools).
- On success the API returns only the new **id** (`{ "id": 53487554 }`) — read
  the full record back with `get_ledger`.

```jsonc
// create_ledger
{
  "code": "4200",
  "description": "Huisvestingskosten",
  "category": "VW"
  // no "confirm" → returns the planned ledger without creating it
}
```

Corrections go through `PATCH /v1/ledger/{id}`, which this server does not wrap
yet — edit the ledger in the e-Boekhouden web UI. Note that the category of a
ledger with booked mutations can no longer be changed freely (`LEDG_014` /
`LEDG_015`). There is **no** `DELETE` endpoint: a ledger cannot be removed via
the API.

---

## Testing

```bash
npm run dev        # run from TypeScript source (tsx)
npm run inspect    # open the MCP Inspector against the built server
npm run whoami     # standalone auth probe
npm test           # build + node:test regression suite
npm run lint       # prettier check of source, tests, and CI workflow
```

---

## Architecture

```
src/
  index.ts                 # MCP wiring: credentials merge, tool registration, stdio transport
  eboekhouden-client.ts    # REST client: session cache, request(), pagination, error mapping
  tools/
    result.ts              # shared ok()/fail()/guard() result helpers
    auth.ts                # whoami, reload_credentials
    administrations.ts     # list_administrations, get_linked_administrations
    ledgers.ts             # get_ledger(s), balances
    ledgers-write.ts       # create_ledger (gated write tool)
    relations.ts           # get_relation(s)
    relations-write.ts     # create_relation (gated write tool)
    write-helpers.ts       # shared write gate + body helpers
    mutations.ts           # get_mutation(s), outstanding invoices
    mutations-write.ts     # create_purchase/sales_mutation + create_payment + create_money_spent/received
    invoices.ts            # get_invoice(s)
    invoices-write.ts      # create_sales_invoice (gated write tool)
    masterdata.ts          # products, product groups, cost centers, units
scripts/
  whoami.ts                # standalone auth probe
  list-administrations.ts  # standalone GET /v1/administration probe
```

All tools go through `EboekhoudenClient.request()`, which transparently
acquires/renews the session token and retries once on a 401.

---

## Roadmap

- **v0.1** — read-only MVP.
- **v0.2** — first gated write tool (`create_purchase_mutation`).
- **v0.3** — write suite: `create_payment`, `create_money_spent`,
  `create_sales_invoice`, `create_relation`, plus shared write helpers.
- **v1.0** — first stable release: received payments on sales invoices
  (`create_payment` `direction: "received"`) and sales-invoice processing into
  the accounting; the read + write tool set is considered stable.
- **v1.1** — `create_ledger` (general-ledger accounts); every write response
  reports the target administration.
- **v1.2** — `create_money_received` (*Geld ontvangen*, type 5), the mirror of
  `create_money_spent`; mutation rows validate `vatCode` against the API's enum.
- **v1.3** — `create_sales_mutation` (*Factuur verstuurd*, type 2): book sales
  invoices made outside e-Boekhouden, without the invoicing module.
- **Planned** — the remaining write tools (products, cost centers), an
  `update_ledger` wrapper around `PATCH /v1/ledger/{id}`, and richer
  sales-invoice options (email/PDF, direct debit).

---

## About CodeMill

This project is built and maintained by [**CodeMill
Solutions**](https://codemill.dev), a Dutch software development agency
specializing in custom web applications, API integrations, mobile apps, and AI
agents & automation for small and medium-sized businesses.

Founded by engineers with 20+ years of combined experience, CodeMill favors
short communication lines, direct client relationships, and open-source
foundations to avoid vendor lock-in. A recurring focus is connecting accounting
and ERP systems to modern AI workflows — this MCP server sits alongside sibling
projects such as
[`@codemill-solutions/yuki-mcp`](https://www.npmjs.com/package/@codemill-solutions/yuki-mcp)
and
[`@codemill-solutions/twinfield-mcp`](https://www.npmjs.com/package/@codemill-solutions/twinfield-mcp),
bringing Dutch accounting platforms within reach of AI agents.

Based in Noord-Brabant and Overijssel (Netherlands), working bilingually in
Dutch and English across the Netherlands and the broader European market.

📧 Interested in a custom integration? Reach out via [codemill.dev](https://codemill.dev).

---

## License

MIT © CodeMill Solutions B.V.
