import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EboekhoudenClient, clampOffset } from '../src/eboekhouden-client.js';
import { offsetSchema } from '../src/tools/schemas.js';

describe('list offset and truncation', () => {
  it('accepts a non-negative offset and rejects a negative one', () => {
    assert.equal(offsetSchema.parse(0), 0);
    assert.equal(offsetSchema.parse(1000), 1000);
    assert.equal(offsetSchema.parse(undefined), undefined);
    assert.throws(() => offsetSchema.parse(-1));
    assert.equal(clampOffset(undefined), 0);
    assert.equal(clampOffset(25), 25);
  });

  it('starts paginate() at the requested offset and reports truncation', async () => {
    const client = new EboekhoudenClient('demo', new Map([['demo', { apiToken: 't' }]]));
    const seen: number[] = [];
    client.request = (async (options: { query?: { offset?: number; limit?: number } }) => {
      const offset = Number(options.query?.offset ?? 0);
      const limit = Number(options.query?.limit ?? 100);
      seen.push(offset);
      const items = Array.from({ length: Math.min(limit, 2500 - offset) }, (_, i) => ({ id: offset + i }));
      return { items, count: 2500 };
    }) as typeof client.request;

    const first = await client.paginate<{ id: number }>('/mutation', { maxItems: 1000, limit: 100 });
    assert.equal(first.items.length, 1000);
    assert.equal(first.items[0]?.id, 0);
    assert.equal(first.truncated, true);
    assert.equal(first.nextOffset, 1000);
    assert.equal(seen[0], 0);

    const second = await client.paginate<{ id: number }>('/mutation', {
      maxItems: 1000,
      limit: 100,
      offset: first.nextOffset,
    });
    assert.equal(second.items[0]?.id, 1000);
    assert.equal(second.offset, 1000);
    assert.equal(second.truncated, true);
    assert.equal(second.nextOffset, 2000);

    const last = await client.paginate<{ id: number }>('/mutation', {
      maxItems: 1000,
      limit: 100,
      offset: 2000,
    });
    assert.equal(last.items.length, 500);
    assert.equal(last.truncated, false);
    assert.equal(last.nextOffset, undefined);
  });
});
