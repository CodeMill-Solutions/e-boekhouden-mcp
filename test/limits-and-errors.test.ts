import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AxiosError } from 'axios';
import { clampMaxItems, MAX_LIST_ITEMS, translateApiError } from '../src/eboekhouden-client.js';
import { invoiceTextSchema, MAX_LINE_ITEMS, maxItemsSchema, relationNoteSchema } from '../src/tools/schemas.js';
import { SALE_VAT_CODES, VAT_CODES } from '../src/tools/vat-codes.js';
import { z } from 'zod';

describe('maxItems cap', () => {
  it('accepts 1000 and rejects 1001', () => {
    assert.equal(maxItemsSchema.parse(1000), 1000);
    assert.equal(maxItemsSchema.parse(undefined), undefined);
    assert.throws(() => maxItemsSchema.parse(1001));
    assert.throws(() => maxItemsSchema.parse(0));
  });

  it('clamps paginate() caps to 1000', () => {
    assert.equal(clampMaxItems(undefined), MAX_LIST_ITEMS);
    assert.equal(clampMaxItems(50), 50);
    assert.equal(clampMaxItems(1000), 1000);
    assert.equal(clampMaxItems(50_000), 1000);
    assert.equal(clampMaxItems(-5), MAX_LIST_ITEMS);
  });
});

describe('API error redaction', () => {
  it('keeps structured code/message and drops raw response bodies', () => {
    const structured = new AxiosError('fail');
    structured.response = {
      status: 400,
      statusText: 'Bad Request',
      data: { code: 'MUT_019', message: 'Invoice number already exists' },
      headers: {},
      config: {} as never,
    };
    const structuredErr = translateApiError(structured, 'POST /mutation');
    assert.match(structuredErr.message, /MUT_019/);
    assert.match(structuredErr.message, /HTTP 400/);

    const raw = new AxiosError('fail');
    raw.response = {
      status: 502,
      statusText: 'Bad Gateway',
      data: '<html>internal stack and secret-token-value</html>',
      headers: {},
      config: {} as never,
    };
    const rawErr = translateApiError(raw, 'GET /ledger');
    assert.match(rawErr.message, /HTTP 502/);
    assert.equal(rawErr.message.includes('secret-token-value'), false);
    assert.equal(rawErr.message.includes('<html>'), false);
    assert.equal(rawErr.message.includes('body:'), false);
  });
});

describe('create_sales_invoice VAT enum', () => {
  it('accepts sale codes and rejects purchase codes', () => {
    const schema = z.enum(SALE_VAT_CODES);
    assert.equal(schema.parse('HOOG_VERK_21'), 'HOOG_VERK_21');
    assert.throws(() => schema.parse('HOOG_INK_21'));
  });

  it('accepts Belgian sale codes and rejects Belgian purchase codes', () => {
    const schema = z.enum(SALE_VAT_CODES);
    assert.equal(schema.parse('BE_21_VERK'), 'BE_21_VERK');
    assert.equal(schema.parse('BE_6_VERK'), 'BE_6_VERK');
    assert.equal(schema.parse('BE_IC_VERK'), 'BE_IC_VERK');
    assert.throws(() => schema.parse('BE_21_INK'));
  });
});

describe('mutation VAT enum', () => {
  it('includes Belgian purchase and sale codes from the API documentation', () => {
    const schema = z.enum(VAT_CODES);
    assert.equal(schema.parse('BE_21_INK'), 'BE_21_INK');
    assert.equal(schema.parse('BE_21_VERK'), 'BE_21_VERK');
    assert.equal(schema.parse('BE_IC_VERK'), 'BE_IC_VERK');
  });
});

describe('OpenAPI-aligned caps', () => {
  it('allows invoice text up to 35000 and relation notes up to 40000', () => {
    assert.equal(invoiceTextSchema.parse('x'.repeat(35000)).length, 35000);
    assert.throws(() => invoiceTextSchema.parse('x'.repeat(35001)));
    assert.equal(relationNoteSchema.parse('n'.repeat(40000)).length, 40000);
    assert.throws(() => relationNoteSchema.parse('n'.repeat(40001)));
    assert.equal(MAX_LINE_ITEMS, 500);
  });
});
