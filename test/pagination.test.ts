import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EboekhoudenClient, clampOffset } from '../src/eboekhouden-client.js';
import { offsetSchema } from '../src/tools/schemas.js';

function mockListClient(total: number): { client: EboekhoudenClient; seen: number[] } {
  const client = new EboekhoudenClient('demo', new Map([['demo', { apiToken: 't' }]]));
  const seen: number[] = [];
  client.request = (async (options: { query?: { offset?: number; limit?: number } }) => {
    const offset = Number(options.query?.offset ?? 0);
    const limit = Number(options.query?.limit ?? 100);
    seen.push(offset);
    const size = Math.max(0, Math.min(limit, total - offset));
    const items = Array.from({ length: size }, (_, i) => ({ id: offset + i }));
    // Spec reading: count is the number of retrieved items, not the total.
    return { items, count: items.length };
  }) as typeof client.request;
  return { client, seen };
}

describe('list offset and truncation', () => {
  it('accepts a non-negative offset and rejects a negative one', () => {
    assert.equal(offsetSchema.parse(0), 0);
    assert.equal(offsetSchema.parse(1000), 1000);
    assert.equal(offsetSchema.parse(undefined), undefined);
    assert.throws(() => offsetSchema.parse(-1));
    assert.equal(clampOffset(undefined), 0);
    assert.equal(clampOffset(25), 25);
  });

  it('starts paginate() at the requested offset and reports truncation without using count as a total', async () => {
    const { client, seen } = mockListClient(2500);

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

  it('marks truncated when the cap lands exactly on a page boundary and more rows remain', async () => {
    const { client } = mockListClient(500);
    const page = await client.paginate<{ id: number }>('/mutation', { maxItems: 200, limit: 100 });
    assert.equal(page.items.length, 200);
    assert.equal(page.truncated, true);
    assert.equal(page.nextOffset, 200);
  });

  it('does not mark truncated on a short last page', async () => {
    const { client } = mockListClient(250);
    const page = await client.paginate<{ id: number }>('/mutation', { maxItems: 1000, limit: 100 });
    assert.equal(page.items.length, 250);
    assert.equal(page.truncated, false);
    assert.equal(page.nextOffset, undefined);
  });

  it('honours an offset in the middle of a page', async () => {
    const { client, seen } = mockListClient(250);
    const page = await client.paginate<{ id: number }>('/mutation', {
      maxItems: 1000,
      limit: 100,
      offset: 50,
    });
    assert.equal(seen[0], 50);
    assert.equal(page.offset, 50);
    assert.equal(page.items[0]?.id, 50);
    assert.equal(page.items.length, 200);
    assert.equal(page.truncated, false);
  });

  it('reports truncated when the total is an exact multiple of the page size and the cap is hit', async () => {
    const { client } = mockListClient(1000);
    const page = await client.paginate<{ id: number }>('/mutation', { maxItems: 1000, limit: 100 });
    assert.equal(page.items.length, 1000);
    assert.equal(page.truncated, true);
    assert.equal(page.nextOffset, 1000);

    const extra = await client.paginate<{ id: number }>('/mutation', {
      maxItems: 1000,
      limit: 100,
      offset: page.nextOffset,
    });
    assert.equal(extra.items.length, 0);
    assert.equal(extra.truncated, false);
  });

  it('marks truncated when the last page has more rows than fit in the remaining cap', async () => {
    const { client } = mockListClient(500);
    const page = await client.paginate<{ id: number }>('/mutation', { maxItems: 150, limit: 100 });
    assert.equal(page.items.length, 150);
    assert.equal(page.items[149]?.id, 149);
    assert.equal(page.truncated, true);
    assert.equal(page.nextOffset, 150);
  });
});
