import { z } from 'zod';
import { MAX_LIST_ITEMS } from '../eboekhouden-client.js';

/** Optional credentials-file label selecting which API token to use. */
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

/** Short filter / identifier strings (codes, names, invoice numbers). */
export const filterStringSchema = z.string().max(200);

/** Invoice numbers and similar short business keys. */
export const invoiceNumberSchema = z.string().min(1).max(50);

/** Dates and other short tokens. */
export const shortStringSchema = z.string().max(32);

/** Free-text descriptions, notes, and invoice text. */
export const longTextSchema = z.string().max(2000);

/** Maximum booking / invoice lines accepted in one write call. */
export const MAX_LINE_ITEMS = 100;
