import { describe, expect, it } from 'vitest';
import { RadarService } from '../../src/application/radarService.js';
import { AtomicDiskCache } from '../../src/infrastructure/cache.js';
import { loadConfig } from '../../src/infrastructure/config.js';
import { ErrorLogger } from '../../src/infrastructure/logger.js';
import { SocrataClient } from '../../src/infrastructure/socrataClient.js';
import { MCP_TOOLS, handleMcpJsonRpc } from '../../src/interfaces/mcp/mcpHandler.js';

function createFixtureService(): RadarService {
  const config = loadConfig({ OFFLINE_FIXTURES: 'true' });
  const cache = new AtomicDiskCache('/tmp/radar-escola-mcp-unused');
  const logger = new ErrorLogger('/tmp/radar-escola-mcp-logs', '');
  return new RadarService(new SocrataClient({ config, cache, logger }));
}

describe('handleMcpJsonRpc', () => {
  it('handles initialize, notifications/initialized, ping, and tools/list', async () => {
    const service = createFixtureService();

    const init = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
      service
    );
    expect(init.statusCode).toBe(200);
    expect(init.body).toMatchObject({
      jsonrpc: '2.0',
      id: 1,
      result: { protocolVersion: '2025-03-26', serverInfo: { name: 'radar-escola-cat' } }
    });

    const notif = await handleMcpJsonRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, service);
    expect(notif).toEqual({ statusCode: 202, body: null });

    const notifWithId = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 2, method: 'notifications/initialized' },
      service
    );
    expect(notifWithId.statusCode).toBe(200);

    const ping = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 3, method: 'ping' }, service);
    expect(ping).toEqual({ statusCode: 200, body: { jsonrpc: '2.0', id: 3, result: {} } });

    const list = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 4, method: 'tools/list' }, service);
    expect(list.statusCode).toBe(200);
    expect(MCP_TOOLS).toHaveLength(4);
    expect(MCP_TOOLS.every((tool) => tool.annotations.readOnlyHint === true)).toBe(true);
  });

  it('executes all 4 read-only tools and handles not-found centers', async () => {
    const service = createFixtureService();

    const loc = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_locations', arguments: {} } },
      service
    );
    expect((loc.body as { result: { structuredContent: { catalog: { totalCentres: number } } } }).result.structuredContent.catalog.totalCentres).toBe(8);

    const search = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'search_centres', arguments: { municipi: 'Barcelona', etapa: 'i3' } }
      },
      service
    );
    expect((search.body as { result: { structuredContent: { total: number } } }).result.structuredContent.total).toBe(2);

    const detail = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'get_centre_detail', arguments: { codi_centre: '08001443' } }
      },
      service
    );
    expect((detail.body as { result: { isError: boolean } }).result.isError).toBe(false);

    const missing = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'get_centre_detail', arguments: { codi_centre: '99999999' } }
      },
      service
    );
    expect((missing.body as { result: { isError: boolean } }).result.isError).toBe(true);

    const radio = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'get_territory_radiografia', arguments: { municipi: 'Barcelona' } }
      },
      service
    );
    expect((radio.body as { result: { structuredContent: { radiografia: { totalCentres: number } } } }).result.structuredContent.radiografia.totalCentres).toBe(2);
  });

  it('returns standard JSON-RPC errors for malformed envelopes, unknown methods, and invalid params', async () => {
    const service = createFixtureService();

    const badEnv = await handleMcpJsonRpc({ foo: 'bar' }, service);
    expect(badEnv.statusCode).toBe(400);
    expect((badEnv.body as { error: { code: number } }).error.code).toBe(-32600);

    const unknownMethod = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'resources/list' }, service);
    expect((unknownMethod.body as { error: { code: number } }).error.code).toBe(-32601);

    const unknownTool = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'delete_all' } },
      service
    );
    expect((unknownTool.body as { error: { code: number } }).error.code).toBe(-32602);

    const badFilter = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'search_centres', arguments: { bbox: 'bad' } } },
      service
    );
    expect((badFilter.body as { error: { code: number } }).error.code).toBe(-32602);

    const badCode = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_centre_detail', arguments: { codi_centre: 'abc' } } },
      service
    );
    expect((badCode.body as { error: { code: number } }).error.code).toBe(-32602);

    const badArgs = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'list_locations', arguments: 'bad' } },
      service
    );
    expect((badArgs.body as { error: { code: number } }).error.code).toBe(-32602);
  });
});
