import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { EboekhoudenClient } from '../eboekhouden-client.js';
import { guard } from './result.js';
import {
  compact,
  envInt,
  gatedWrite,
  resolveTermOfPayment,
  resolveSingleLedger,
  writesEnabled,
  targetAdministration,
  targetsDefaultAdministration,
} from './write-helpers.js';
import {
  administrationSchema,
  invoiceItemCodeSchema,
  invoiceItemDescriptionSchema,
  invoiceNumberSchema,
  invoiceReferenceSchema,
  invoiceTextSchema,
  MAX_LINE_ITEMS,
} from './schemas.js';
import { SALE_VAT_CODES } from './vat-codes.js';

/**
 * Register sales-invoice (verkoopfactuur) write tools.
 *
 * Same guards as the other write tools (env gate + dry-run/confirm) via
 * `gatedWrite`. Endpoint: POST /v1/invoice (the invoicing module).
 *
 * The invoicing module requires a `templateId` (invoice layout) and each line
 * needs a revenue ledger; both are administration-specific. To avoid baking one
 * administration's ids into this package, they may be supplied per call or via
 * environment defaults:
 *   - EBOEKHOUDEN_INVOICE_TEMPLATE_ID  (templateId)
 *   - EBOEKHOUDEN_REVENUE_LEDGER_ID    (item ledgerId)
 *   - EBOEKHOUDEN_DEFAULT_UNIT_ID      (item unitId, optional)
 *   - EBOEKHOUDEN_DEBTOR_LEDGER_ID     (debtor ledger for processing, optional)
 * Each of these is a single global value, so it can only belong to the default
 * administration; a call that targets another one ignores them (as
 * `create_sales_mutation` does) and needs the ids passed explicitly.
 * A clear error is thrown when a required id is neither passed nor configured.
 *
 * By default the invoice is also processed into the accounting (the "Factuur
 * direct verwerken in de boekhouding" checkbox) by sending a `mutation` object
 * with the debtor ledger. Without it the invoice stays a concept (not journaled,
 * no open post). Pass `process: false` to create a concept invoice instead.
 */

export function registerInvoiceWriteTools(server: McpServer, client: EboekhoudenClient): void {
  server.registerTool(
    'create_sales_invoice',
    {
      description:
        'Create a sales invoice (verkoopfactuur) via POST /v1/invoice. ' +
        'WRITE TOOL — disabled unless EBOEKHOUDEN_ALLOW_WRITES=true. Dry-run by default unless ' +
        '`confirm: true`. `invoiceNumber` is optional (e-Boekhouden auto-numbers when omitted). ' +
        'Each item needs a description, pricePerUnit, a sale VAT code (default HOOG_VERK_21) and ' +
        'a revenue ledger. `templateId` and the revenue `ledgerId` are administration-specific: ' +
        'pass them per call or configure EBOEKHOUDEN_INVOICE_TEMPLATE_ID / ' +
        'EBOEKHOUDEN_REVENUE_LEDGER_ID / EBOEKHOUDEN_DEFAULT_UNIT_ID. ' +
        'If `termOfPayment` is omitted it is taken from the relation (then 14 days); see ' +
        '`termOfPaymentSource`.',
      inputSchema: {
        relationId: z.number().int().describe('Customer relation id.'),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be ISO format YYYY-MM-DD.')
          .describe('Invoice date in ISO format YYYY-MM-DD.'),
        items: z
          .array(
            z.object({
              description: invoiceItemDescriptionSchema.describe('Line description.'),
              pricePerUnit: z.number().describe('Price per unit (excl/incl per inExVat).'),
              quantity: z.number().optional().describe('Quantity (default 1).'),
              vatCode: z.enum(SALE_VAT_CODES).optional().describe('Sale VAT code (default HOOG_VERK_21).'),
              ledgerId: z.number().int().optional().describe('Revenue ledger id (or EBOEKHOUDEN_REVENUE_LEDGER_ID).'),
              unitId: z.number().int().optional().describe('Unit id (or EBOEKHOUDEN_DEFAULT_UNIT_ID).'),
              code: invoiceItemCodeSchema.optional().describe('Optional item code.'),
            }),
          )
          .min(1)
          .max(MAX_LINE_ITEMS)
          .describe('One or more invoice lines.'),
        invoiceNumber: invoiceNumberSchema.optional().describe('Optional; e-Boekhouden auto-numbers when omitted.'),
        process: z
          .boolean()
          .optional()
          .describe(
            'Process the invoice into the accounting (default true). False = create a concept invoice (not journaled).',
          ),
        debtorLedgerId: z
          .number()
          .int()
          .optional()
          .describe(
            'Debtor ledger id for the processing mutation (or EBOEKHOUDEN_DEBTOR_LEDGER_ID). Auto-resolved when omitted.',
          ),
        templateId: z
          .number()
          .int()
          .optional()
          .describe('Invoice layout template id (or EBOEKHOUDEN_INVOICE_TEMPLATE_ID).'),
        termOfPayment: z.number().int().optional().describe('Payment term in days. Omit to take it from the relation.'),
        inExVat: z.enum(['IN', 'EX']).optional().describe('Item prices incl ("IN") or excl ("EX", default) VAT.'),
        reference: invoiceReferenceSchema.optional().describe('Optional reference.'),
        text: invoiceTextSchema.optional().describe('Optional invoice text.'),
        confirm: z
          .boolean()
          .optional()
          .describe('Set true to actually create. When false/omitted, returns a dry-run preview only.'),
        administration: administrationSchema,
      },
    },
    async ({
      relationId,
      date,
      items,
      invoiceNumber,
      process,
      debtorLedgerId,
      templateId,
      termOfPayment,
      inExVat,
      reference,
      text,
      confirm,
      administration,
    }) =>
      guard(async () => {
        // The EBOEKHOUDEN_*_ID defaults are one global value each, so they apply
        // to the default administration only; another one needs them passed in.
        const envId = targetsDefaultAdministration(client, administration)
          ? envInt
          : (): number | undefined => undefined;

        const tpl = templateId ?? envId('EBOEKHOUDEN_INVOICE_TEMPLATE_ID');
        if (tpl === undefined) {
          throw new Error(
            'templateId is required: pass it or set EBOEKHOUDEN_INVOICE_TEMPLATE_ID. ' +
              'Invoice templates are administration-specific (see existing invoices for the id).',
          );
        }
        const defRevenue = envId('EBOEKHOUDEN_REVENUE_LEDGER_ID');
        const defUnit = envId('EBOEKHOUDEN_DEFAULT_UNIT_ID');

        const mappedItems = items.map((it) => {
          const ledgerId = it.ledgerId ?? defRevenue;
          if (ledgerId === undefined) {
            throw new Error(
              'Each item needs a revenue ledgerId: pass item.ledgerId or set EBOEKHOUDEN_REVENUE_LEDGER_ID.',
            );
          }
          return compact({
            quantity: it.quantity ?? 1,
            unitId: it.unitId ?? defUnit,
            code: it.code,
            description: it.description,
            pricePerUnit: it.pricePerUnit,
            vatCode: it.vatCode ?? 'HOOG_VERK_21',
            ledgerId,
          });
        });

        const { term, source } = await resolveTermOfPayment(client, administration, relationId, termOfPayment, 14);

        // Process into the accounting (the "direct verwerken" checkbox): sending a
        // `mutation` object journals the invoice. Resolve the debtor ledger only
        // when we'll actually write, to avoid a needless lookup on a blocked call.
        let mutation: Record<string, unknown> | undefined;
        if (process !== false) {
          let debtor = debtorLedgerId ?? envId('EBOEKHOUDEN_DEBTOR_LEDGER_ID');
          if (debtor === undefined && writesEnabled()) {
            debtor = await resolveSingleLedger(client, administration, 'DEB', 'debtor');
          }
          if (debtor !== undefined) mutation = { ledgerId: debtor };
        }

        const body = compact({
          invoiceNumber,
          relationId,
          date,
          termOfPayment: term,
          inExVat: inExVat ?? 'EX',
          templateId: tpl,
          reference,
          text,
          mutation,
          items: mappedItems,
        });

        return gatedWrite({
          confirm,
          statusKey: 'created',
          plannedKey: 'plannedInvoice',
          resultKey: 'invoice',
          administration: targetAdministration(client, administration),
          body,
          extra: { termOfPaymentSource: source },
          execute: () => client.request({ administration, method: 'POST', path: '/invoice', body }),
        });
      }),
  );
}
