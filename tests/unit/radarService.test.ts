import { describe, expect, it } from 'vitest';
import { RadarService } from '../../src/application/radarService.js';
import { AtomicDiskCache } from '../../src/infrastructure/cache.js';
import { loadConfig } from '../../src/infrastructure/config.js';
import { ErrorLogger } from '../../src/infrastructure/logger.js';
import { SocrataClient } from '../../src/infrastructure/socrataClient.js';

function createFixtureService(): RadarService {
  const config = loadConfig({ OFFLINE_FIXTURES: 'true' });
  const cache = new AtomicDiskCache('/tmp/radar-escola-service-unused');
  const logger = new ErrorLogger('/tmp/radar-escola-service-logs', '');
  const client = new SocrataClient({ config, cache, logger });
  return new RadarService(client);
}

describe('RadarService', () => {
  it('returns location catalog and scoped center listings with pagination', async () => {
    const service = createFixtureService();

    const locations = await service.getLocations();
    expect(locations.meta.source).toBe('fixtures');
    expect(locations.catalog.totalCentres).toBe(8);
    expect(locations.catalog.municipis.some((m) => m.nom === 'Barcelona')).toBe(true);

    const bcn = await service.listCentres({ municipi: 'Barcelona', limit: 1, offset: 0 });
    expect(bcn.total).toBe(2);
    expect(bcn.items).toHaveLength(1);
    expect(bcn.items[0]?.centre.denominacioCompleta).toBe('Amor de Dios');

    const comarca = await service.listCentres({ comarca: 'Baix Llobregat' });
    expect(comarca.total).toBe(2);
    expect(comarca.meta.obligatoria.source).toBe('fixtures');
  });

  it('retrieves single center details and returns null for unknown or invalid codes', async () => {
    const service = createFixtureService();

    const found = await service.getCentreDetail('8001443');
    expect(found.item?.centre.codiCentre).toBe('08001443');
    expect(found.item?.assignacions.length).toBeGreaterThanOrEqual(2);

    const missing = await service.getCentreDetail('99999999');
    expect(missing.item).toBeNull();

    const invalid = await service.getCentreDetail('not-a-code');
    expect(invalid.item).toBeNull();
  });

  it('builds aggregated territory radiografia scoped by filter', async () => {
    const service = createFixtureService();

    const radio = await service.getRadiografia({ municipi: 'Barcelona' });
    expect(radio.radiografia.totalCentres).toBe(2);
    expect(radio.radiografia.centresPrivats).toBe(2);
    expect(radio.radiografia.scope.municipi).toBe('Barcelona');
    expect(radio.radiografia.perEtapa.map((e) => e.etapa)).toContain('i3');
  });
});
