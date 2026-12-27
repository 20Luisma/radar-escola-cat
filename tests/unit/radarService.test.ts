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

  it('memoizes normalized directory and assignments until fetchedAt changes', async () => {
    let dirVersion = '2026-12-27T10:00:00.000Z';
    let assignVersion = '2026-12-27T10:00:00.000Z';
    let dirName = 'Escola Inicial';
    let oferta = '20';

    const fakeClient = {
      async fetchCentresDirectory() {
        return {
          rows: [
            {
              codi_centre: '08001111',
              denominaci_completa: dirName,
              codi_naturalesa: '1',
              nom_naturalesa: 'Públic',
              codi_municipi: '08019',
              nom_municipi: 'Barcelona',
              codi_comarca: '13',
              nom_comarca: 'Barcelonès'
            }
          ],
          meta: { datasetId: 'kvmv-ahh4', source: 'live' as const, fetchedAt: dirVersion, rowCount: 1 }
        };
      },
      async fetchObligatoria() {
        return {
          rows: [
            {
              codi_centre: '08001111',
              codi_ensenyament: 'EINF2C',
              nom_ensenyament: 'Educació infantil: Parvulari',
              nivell: '1',
              oferta_inicial_grups: '1',
              oferta_inicial_places: oferta,
              places_ofertades_a_la: oferta,
              assignacions_1a_peticio: '15',
              assignacions: '15'
            }
          ],
          meta: { datasetId: '99md-r3rq', source: 'live' as const, fetchedAt: assignVersion, rowCount: 1 }
        };
      },
      async fetchPostObligatoria() {
        return {
          rows: [],
          meta: { datasetId: 'wjaf-jxmt', source: 'live' as const, fetchedAt: assignVersion, rowCount: 0 }
        };
      }
    } as unknown as SocrataClient;

    const service = new RadarService(fakeClient);
    const first = await service.listCentres({ municipi: '08019' });
    expect(first.items[0]?.centre.denominacioCompleta).toBe('Escola Inicial');
    expect(first.items[0]?.summary.placesOfertades).toBe(20);

    // Same fetchedAt hits memo even if underlying stub mutates.
    dirName = 'Escola Actualitzada';
    oferta = '25';
    const memoHit = await service.listCentres({ municipi: '08019' });
    expect(memoHit.items[0]?.centre.denominacioCompleta).toBe('Escola Inicial');
    expect(memoHit.items[0]?.summary.placesOfertades).toBe(20);

    // Changing fetchedAt invalidates memo and refreshes normalized output.
    dirVersion = '2026-12-27T11:00:00.000Z';
    assignVersion = '2026-12-27T11:00:00.000Z';
    const refreshed = await service.listCentres({ municipi: '08019' });
    expect(refreshed.items[0]?.centre.denominacioCompleta).toBe('Escola Actualitzada');
    expect(refreshed.items[0]?.summary.placesOfertades).toBe(25);
  });
});
