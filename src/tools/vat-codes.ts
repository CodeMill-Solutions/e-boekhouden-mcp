/**
 * VAT codes accepted by the e-Boekhouden API.
 *
 * The OpenAPI enum (`VatCode`) lists the Dutch codes. The API documentation
 * (`https://api.e-boekhouden.nl/scalar/`) also lists Belgian codes; those are
 * included here so BE administrations are not rejected at input.
 */

/** Dutch codes from the OpenAPI `VatCode` enum. */
export const NL_VAT_CODES = [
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

/** Belgian codes from the API documentation VAT table. */
export const BE_VAT_CODES = [
  'BE_0_INK',
  'BE_6_INK',
  'BE_12_INK',
  'BE_21_INK',
  'BE_VERL_0_INK',
  'BE_VERL_6_INK',
  'BE_VERL_12_INK',
  'BE_VERL_21_INK',
  'BE_IC_D_0_INK',
  'BE_IC_D_6_INK',
  'BE_IC_D_12_INK',
  'BE_IC_D_21_INK',
  'BE_IC_0_INK',
  'BE_IC_6_INK',
  'BE_IC_12_INK',
  'BE_IC_21_INK',
  'BE_IMP_0_INK',
  'BE_IMP_6_INK',
  'BE_IMP_12_INK',
  'BE_IMP_21_INK',
  'BE_0_VERK',
  'BE_6_VERK',
  'BE_12_VERK',
  'BE_21_VERK',
  'BE_IC_D_VERK',
  'BE_VERL_VERK',
  'BE_IC_VERK',
  'BE_EXP_VERK',
] as const;

/** Every VAT code mutation tools accept (NL OpenAPI enum + BE documentation). */
export const VAT_CODES = [...NL_VAT_CODES, ...BE_VAT_CODES] as const;

export type VatCode = (typeof VAT_CODES)[number];

/**
 * Sale-type VAT codes. Used by sales invoices and type-2 mutations.
 * BI_EU_VERK is included even though the NL table labels it Purchase —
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
  'BE_0_VERK',
  'BE_6_VERK',
  'BE_12_VERK',
  'BE_21_VERK',
  'BE_IC_D_VERK',
  'BE_VERL_VERK',
  'BE_IC_VERK',
  'BE_EXP_VERK',
] as const satisfies readonly VatCode[];
