import { z } from 'zod';
import { MAX_LIST_ITEMS } from '../eboekhouden-client.js';

/**
 * Caps taken from the e-Boekhouden OpenAPI spec (`https://api.e-boekhouden.nl/openapi/v1.json`).
 * Where the spec has no maxLength/maxItems, a generous cap is used and noted.
 */

/** Optional credentials-file label selecting which API token to use. Local selector, not an API field. */
export const administrationSchema = z
  .string()
  .min(1)
  .max(100)
  .optional()
  .describe('Credentials label. Defaults to EBOEKHOUDEN_ADMINISTRATION.');

/** Cap on auto-paginated list tools. */
export const maxItemsSchema = z
  .number()
  .int()
  .positive()
  .max(MAX_LIST_ITEMS)
  .optional()
  .describe(`Cap on total items returned (default ${MAX_LIST_ITEMS}, max ${MAX_LIST_ITEMS}).`);

/** Start offset for auto-paginated list tools. Spec: offset minimum 0. */
export const offsetSchema = z
  .number()
  .int()
  .min(0)
  .optional()
  .describe('Zero-based start offset. Use `nextOffset` from a truncated response to fetch the next page.');

/**
 * List-tool filters. The spec does not declare maxLength on most GET filters
 * (ledger `code`/`category` are 10). Generous cap.
 */
export const filterStringSchema = z.string().max(200);

/** Invoice numbers. Spec: POST invoice/mutation `invoiceNumber` maxLength 50. */
export const invoiceNumberSchema = z.string().min(1).max(50);

/** Dates and other short tokens. Spec dates are YYYY-MM-DD; generous cap. */
export const shortStringSchema = z.string().max(32);

/**
 * Mutation top-level description. Spec maxLength 50, but the live API stores
 * longer values (see mutations-write.ts). Generous cap so valid live input is
 * not rejected.
 */
export const mutationDescriptionSchema = z.string().max(2000);

/**
 * Mutation row description. Spec has no maxLength. Generous cap.
 */
export const mutationRowDescriptionSchema = z.string().max(2000);

/** Invoice `text`. Spec: maxLength 35000. */
export const invoiceTextSchema = z.string().max(35000);

/** Invoice `reference`. Spec: maxLength 50. */
export const invoiceReferenceSchema = z.string().max(50);

/** Invoice item `code`. Spec: maxLength 50. */
export const invoiceItemCodeSchema = z.string().max(50);

/** Invoice item `description`. Spec has no maxLength. Generous cap. */
export const invoiceItemDescriptionSchema = z.string().min(1).max(4000);

/** Relation `note`. Spec: maxLength 40000. */
export const relationNoteSchema = z.string().max(40000);

/** Payment reference. Spec has no maxLength on POST /v1/mutation. Generous cap. */
export const paymentReferenceSchema = z.string().max(200);

/** Maximum booking / invoice lines. Spec: items/rows maxItems 500. */
export const MAX_LINE_ITEMS = 500;

/** Ledger GET filter `code`/`category`. Spec: maxLength 10. */
export const ledgerFilterSchema = z.string().max(10);
