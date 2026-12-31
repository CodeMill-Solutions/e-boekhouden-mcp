/**
 * Every VAT code POST /v1/mutation accepts (the `rows[].vatCode` enum in the
 * spec). Shared by mutation write tools and `create_sales_invoice`.
 */
export const VAT_CODES = [
  'HOOG_VERK_21',
  'LAAG_VERK_9',
  'VERL_VERK',
  'VERL_VERK_L9',
  'AFW',
  'BU_EU_VERK',
  'BI_EU_VERK',
  'BI_EU_VERK_D',
  'AFST_VERK',
  'LAAG_INK_9',
  'HOOG_INK_21',
  'VERL_INK',
  'AFW_VERK',
  'BU_EU_INK',
  'BI_EU_INK',
  'GEEN',
] as const;

export type VatCode = (typeof VAT_CODES)[number];

/**
 * Sale-type VAT codes. Used by sales invoices and type-2 mutations.
 * BI_EU_VERK is included even though the spec table labels it Purchase —
 * intra-EU goods deliveries are sales (see mutations-write.ts).
 */
export const SALE_VAT_CODES = [
  'HOOG_VERK_21',
  'LAAG_VERK_9',
  'VERL_VERK',
  'VERL_VERK_L9',
  'AFW_VERK',
  'BU_EU_VERK',
  'BI_EU_VERK',
  'BI_EU_VERK_D',
  'AFST_VERK',
  'GEEN',
] as const satisfies readonly VatCode[];
