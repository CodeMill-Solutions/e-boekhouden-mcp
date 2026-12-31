import type { PaginatedResult } from '../eboekhouden-client.js';

/** Shape a paginated list payload with truncation metadata. */
export function listPayload<T>(
  key: string,
  page: PaginatedResult<T>,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    count: page.items.length,
    offset: page.offset,
    truncated: page.truncated,
    ...(page.nextOffset !== undefined ? { nextOffset: page.nextOffset } : {}),
    [key]: page.items,
    ...extra,
  };
}
