import type { RadarService } from '../../application/radarService.js';
import { normalizeCentreCode } from '../../domain/normalizers.js';
import { CURRENT_COURSE } from '../../domain/types.js';
import { OFFICIAL_ATTRIBUTION } from '../http/apiRouter.js';
import {
  VALID_DEMANDA,
  VALID_ETAPES,
  VALID_NATURALESA,
  parseCentreFilterRecord
} from '../http/queryParser.js';

export const MCP_SERVER_INFO = {
  name: 'radar-escola-cat',
  version: '0.1.0'
} as const;

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true
} as const;

const FILTER_PROPERTIES = {
  comarca: { type: 'string', description: 'Comarca code or name (e.g. 13 or Barcelonès).' },
  municipi: { type: 'string', description: 'Municipality 5-digit code or name (e.g. Barcelona).' },
  districte: { type: 'string', description: 'Municipal district code or name (e.g. Eixample).' },
  naturalesa: { type: 'string', enum: [...VALID_NATURALESA], description: 'School ownership type.' },
  etapa: { type: 'string', enum: [...VALID_ETAPES], description: 'Educational or pre-enrollment stage.' },
  nivell: { type: 'string', description: 'Level number within the stage (e.g. 1 for I3).' },
  demanda: { type: 'string', enum: [...VALID_DEMANDA], description: 'First-choice demand bracket.' },
  q: { type: 'string', description: 'Free-text search over school name, code, address, or study.' },
  onlyWithOffer: {
    type: 'boolean',
    description: 'When true, returns only centers with offered seats in 2026/2027 pre-enrollment.'
  },
  bbox: { type: 'string', description: 'WGS84 bounding box: minLon,minLat,maxLon,maxLat.' }
} as const;

export const MCP_TOOLS = [
  {
    name: 'list_locations',
    description:
      'Returns the 2026/2027 Catalonia territorial catalog of comarques, municipalities, and districts with center counts.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: 'search_centres',
    description:
      'Searches Catalonia schools (2026/2027) with objective first-choice demand and supply metrics, sorted alphabetically with zero rankings.',
    inputSchema: {
      type: 'object',
      properties: {
        ...FILTER_PROPERTIES,
        limit: { type: 'integer', minimum: 1, maximum: 500, description: 'Max results (default 100).' },
        offset: { type: 'integer', minimum: 0, description: 'Pagination offset (default 0).' }
      },
      additionalProperties: false
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: 'get_centre_detail',
    description:
      'Returns directory metadata and official 2026/2027 seat assignment records for a single school by its 8-digit codi_centre.',
    inputSchema: {
      type: 'object',
      properties: {
        codi_centre: { type: 'string', description: 'Official 8-digit center code (e.g. 08005771).' }
      },
      required: ['codi_centre'],
      additionalProperties: false
    },
    annotations: READ_ONLY_ANNOTATIONS
  },
  {
    name: 'get_territory_radiografia',
    description:
      'Computes aggregated 2026/2027 supply, first-choice assignment, and demand-bracket statistics across a filtered territory.',
    inputSchema: {
      type: 'object',
      properties: { ...FILTER_PROPERTIES },
      additionalProperties: false
    },
    annotations: READ_ONLY_ANNOTATIONS
  }
] as const;

export interface McpHttpResponse {
  statusCode: number;
  body: unknown | null;
}

type JsonRpcId = string | number | null;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rpcError(statusCode: number, id: JsonRpcId, code: number, message: string): McpHttpResponse {
  return {
    statusCode,
    body: { jsonrpc: '2.0', id, error: { code, message } }
  };
}

function rpcResult(id: JsonRpcId, result: unknown): McpHttpResponse {
  return {
    statusCode: 200,
    body: { jsonrpc: '2.0', id, result }
  };
}

function toolSuccess(id: JsonRpcId, data: unknown): McpHttpResponse {
  return rpcResult(id, {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
    isError: false
  });
}

function toolError(id: JsonRpcId, payload: Record<string, unknown>): McpHttpResponse {
  return rpcResult(id, {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    isError: true
  });
}

async function dispatchToolCall(
  id: JsonRpcId,
  name: string,
  args: Record<string, unknown>,
  radarService: RadarService
): Promise<McpHttpResponse> {
  if (name === 'list_locations') {
    const { catalog, meta } = await radarService.getLocations();
    return toolSuccess(id, {
      course: CURRENT_COURSE,
      catalog,
      meta,
      attribution: OFFICIAL_ATTRIBUTION
    });
  }

  if (name === 'search_centres') {
    const parsed = parseCentreFilterRecord(args);
    if (!parsed.ok) {
      return rpcError(200, id, -32602, `Invalid parameter '${parsed.field}': ${parsed.error}`);
    }
    const { total, items, meta } = await radarService.listCentres(parsed.filter);
    return toolSuccess(id, {
      course: CURRENT_COURSE,
      total,
      count: items.length,
      offset: parsed.filter.offset ?? 0,
      limit: parsed.filter.limit ?? 100,
      items,
      meta,
      attribution: OFFICIAL_ATTRIBUTION
    });
  }

  if (name === 'get_centre_detail') {
    const codiCentre = normalizeCentreCode(args['codi_centre']);
    if (!codiCentre) {
      return rpcError(200, id, -32602, "Invalid parameter 'codi_centre': expected up to 8 digits");
    }
    const { item, meta } = await radarService.getCentreDetail(codiCentre);
    if (!item) {
      return toolError(id, { error: 'centre_not_found', codiCentre });
    }
    return toolSuccess(id, {
      course: CURRENT_COURSE,
      item,
      meta,
      attribution: OFFICIAL_ATTRIBUTION
    });
  }

  if (name === 'get_territory_radiografia') {
    const parsed = parseCentreFilterRecord(args);
    if (!parsed.ok) {
      return rpcError(200, id, -32602, `Invalid parameter '${parsed.field}': ${parsed.error}`);
    }
    const { radiografia, meta } = await radarService.getRadiografia(parsed.filter);
    return toolSuccess(id, {
      course: CURRENT_COURSE,
      radiografia,
      meta,
      attribution: OFFICIAL_ATTRIBUTION
    });
  }

  return rpcError(200, id, -32602, `Unknown tool: ${name}`);
}

/** Handles stateless read-only Streamable HTTP MCP JSON-RPC 2.0 requests. */
export async function handleMcpJsonRpc(
  payload: unknown,
  radarService: RadarService
): Promise<McpHttpResponse> {
  if (!isPlainObject(payload) || payload['jsonrpc'] !== '2.0' || typeof payload['method'] !== 'string') {
    return rpcError(400, null, -32600, 'Invalid Request');
  }

  const method = payload['method'];
  const rawId = payload['id'];
  const hasId = rawId !== undefined;
  const id: JsonRpcId =
    typeof rawId === 'string' || typeof rawId === 'number' || rawId === null ? rawId : null;
  const params = isPlainObject(payload['params']) ? payload['params'] : {};

  if (method === 'initialize') {
    const protocolVersion =
      typeof params['protocolVersion'] === 'string' ? params['protocolVersion'] : '2025-03-26';
    return rpcResult(id, {
      protocolVersion,
      capabilities: { tools: {} },
      serverInfo: MCP_SERVER_INFO
    });
  }

  if (method === 'notifications/initialized') {
    return hasId ? rpcResult(id, {}) : { statusCode: 202, body: null };
  }

  if (method === 'ping') {
    return rpcResult(id, {});
  }

  if (method === 'tools/list') {
    return rpcResult(id, { tools: MCP_TOOLS });
  }

  if (method === 'tools/call') {
    const toolName = params['name'];
    if (typeof toolName !== 'string' || toolName.trim().length === 0) {
      return rpcError(200, id, -32602, "Invalid params: missing tool 'name'");
    }
    const rawArgs = params['arguments'];
    if (rawArgs !== undefined && !isPlainObject(rawArgs)) {
      return rpcError(200, id, -32602, "Invalid params: 'arguments' must be an object");
    }
    return dispatchToolCall(id, toolName, rawArgs ?? {}, radarService);
  }

  return rpcError(200, id, -32601, `Method not found: ${method}`);
}
