import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { EboekhoudenClient } from '../eboekhouden-client.js';
import { ok, guard } from './result.js';
import { administrationSchema, filterStringSchema, maxItemsSchema, offsetSchema } from './schemas.js';
import { listPayload } from './list-result.js';

/**
 * Register relation (relaties) read tools.
 *
 * In e-Boekhouden a **relation** is a contact that can be a customer and/or a
 * supplier — the distinction is carried by the `type` field rather than by
 * separate endpoints.
 *
 * Endpoints:
 *   - GET /v1/relation       → list, with filters (code, type, email, name, city, …)
 *   - GET /v1/relation/{id}  → single relation
 */
export function registerRelationTools(server: McpServer, client: EboekhoudenClient): void {
  server.registerTool(
    'get_relations',
    {
      description:
        'List relations (relaties — customers and/or suppliers). Each item has id, type and ' +
        'code; filter by code, type, email, name, contact or city. Auto-paginated. ' +
        'Calls GET /v1/relation.',
      inputSchema: {
        administration: administrationSchema,
        code: filterStringSchema.optional().describe('Filter by relation code.'),
        type: filterStringSchema.optional().describe('Filter by relation type.'),
        email: filterStringSchema.optional().describe('Filter by email address.'),
        name: filterStringSchema.optional().describe('Filter by (partial) name.'),
        contact: filterStringSchema.optional().describe('Filter by contact person.'),
        city: filterStringSchema.optional().describe('Filter by city.'),
        maxItems: maxItemsSchema,
        offset: offsetSchema,
      },
    },
    async ({ administration, code, type, email, name, contact, city, maxItems, offset }) =>
      guard(async () => {
        const page = await client.paginate('/relation', {
          administration,
          query: { code, type, email, name, contact, city },
          maxItems,
          offset,
        });
        return ok(listPayload('relations', page));
      }),
  );

  server.registerTool(
    'get_relation',
    {
      description:
        'Read a single relation by its numeric id, including full contact details. Calls GET /v1/relation/{id}.',
      inputSchema: {
        id: z.number().int().describe('Numeric relation id.'),
        administration: administrationSchema,
      },
    },
    async ({ id, administration }) =>
      guard(async () => {
        const relation = await client.request({ administration, path: `/relation/${id}` });
        return ok({ relation });
      }),
  );
}
