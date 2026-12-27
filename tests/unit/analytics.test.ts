import { describe, expect, it } from 'vitest';
import {
  buildLocationCatalog,
  buildTerritoryRadiografia,
  computeDemandaNivell,
  filterCentresWithDemand,
  joinCentresWithAssignacions,
  normalizeSearchText,
  summarizeAssignacions
} from '../../src/domain/analytics.js';
import {
  normalizeCentreRow,
  normalizeObligatoriaRow,
  normalizePostObligatoriaRow
} from '../../src/domain/normalizers.js';
import {
  FIXTURE_CENTRES,
  FIXTURE_OBLIGATORIA,
  FIXTURE_POST_OBLIGATORIA
} from '../../src/infrastructure/fixtures.js';

function loadFixtures() {
  const centres = FIXTURE_CENTRES.map((row) => normalizeCentreRow(row)).filter((c) => c !== null);
  const oblig = FIXTURE_OBLIGATORIA.map((row) => normalizeObligatoriaRow(row)).filter((r) => r !== null);
  const post = FIXTURE_POST_OBLIGATORIA.map((row) => normalizePostObligatoriaRow(row)).filter((r) => r !== null);
  return { centres, assignacions: [...oblig, ...post] };
}

describe('analytics', () => {
  it('computes demand levels and summaries accurately', () => {
    expect(normalizeSearchText('  Barcelonès · Educación  ')).toBe('barcelones · educacion');
    expect(computeDemandaNivell(0, 0)).toBe('sense_oferta');
    expect(computeDemandaNivell(40, 36)).toBe('alta');
    expect(computeDemandaNivell(40, 24)).toBe('moderada');
    expect(computeDemandaNivell(40, 23)).toBe('baixa');

    const empty = summarizeAssignacions([]);
    expect(empty).toMatchObject({
      placesOfertades: 0,
      placesVacantsEstimades: 0,
      ratio1aOpcioPct: null,
      ocupacioTotalPct: null,
      demandaNivell: 'sense_oferta',
      registres: 0
    });
  });

  it('joins centers with stage filtering and filters alphabetically without rankings', () => {
    const { centres, assignacions } = loadFixtures();
    const joinedI3 = joinCentresWithAssignacions(centres, assignacions, 'i3');

    const barcelonaI3 = filterCentresWithDemand(joinedI3, {
      municipi: 'barcelona',
      etapa: 'i3'
    });
    expect(barcelonaI3.map((entry) => entry.centre.denominacioCompleta)).toEqual([
      'Amor de Dios',
      'Sagrat Cor-Esclaves'
    ]);

    const districteEixample = filterCentresWithDemand(joinedI3, { districte: 'Eixample' });
    expect(districteEixample).toHaveLength(1);
    expect(districteEixample[0]?.centre.codiCentre).toBe('08005771');

    const altaPublic = filterCentresWithDemand(joinedI3, {
      naturalesa: 'public',
      demanda: 'alta'
    });
    expect(altaPublic).toHaveLength(0); // Abrera I3 is 32/36 = 88.9% -> moderada

    const bySearch = filterCentresWithDemand(joinCentresWithAssignacions(centres, assignacions), {
      q: 'administracio sanitaria'
    });
    expect(bySearch.map((entry) => entry.centre.codiCentre)).toEqual(['08001443']);

    const byFoldedDoubleChar = filterCentresWithDemand(
      joinCentresWithAssignacions(centres, assignacions),
      { q: 'sagrat eixample' }
    );
    expect(byFoldedDoubleChar.map((entry) => entry.centre.codiCentre)).toEqual(['08005771']);

    const byDoubleConsonant = filterCentresWithDemand(
      joinCentresWithAssignacions(centres, assignacions),
      { q: 'barceloness sagrat' }
    );
    expect(byDoubleConsonant.map((entry) => entry.centre.codiCentre)).toEqual([]);

    const bySingleVsDouble = filterCentresWithDemand(
      joinCentresWithAssignacions(centres, assignacions),
      { q: 'amore dios nou baris' }
    );
    expect(bySingleVsDouble.map((entry) => entry.centre.codiCentre)).toEqual([]);

    const byDoubleToSingle = filterCentresWithDemand(
      joinCentresWithAssignacions(centres, assignacions),
      { q: 'amor dios nou baris' }
    );
    expect(byDoubleToSingle.map((entry) => entry.centre.codiCentre)).toEqual(['08008531']);

    const byApostropheMerged = filterCentresWithDemand(
      joinCentresWithAssignacions(centres, assignacions),
      { q: 'eugeni dors' }
    );
    expect(byApostropheMerged.map((entry) => entry.centre.codiCentre)).toEqual(['08001443']);

    const byBbox = filterCentresWithDemand(joinCentresWithAssignacions(centres, assignacions), {
      bbox: [2.1, 41.35, 2.2, 41.45]
    });
    expect(byBbox.map((entry) => entry.centre.codiCentre).sort()).toEqual(['08005771', '08008531']);

    const byComarca = filterCentresWithDemand(joinCentresWithAssignacions(centres, assignacions), {
      comarca: '11'
    });
    expect(byComarca).toHaveLength(2);

    const bySenseOferta = filterCentresWithDemand(
      joinCentresWithAssignacions(centres, assignacions, 'cfps'),
      { demanda: 'sense_oferta', municipi: 'Gavà' }
    );
    expect(bySenseOferta.map((entry) => entry.centre.codiCentre)).toEqual(['08031976']);

    const onlyWithOffer = filterCentresWithDemand(joinCentresWithAssignacions(centres, assignacions), {
      onlyWithOffer: true
    });
    expect(onlyWithOffer).toHaveLength(7);
    expect(onlyWithOffer.some((entry) => entry.centre.codiCentre === '08031976')).toBe(false);
  });

  it('builds sorted location catalog and aggregated territory radiografia', () => {
    const { centres, assignacions } = loadFixtures();
    const catalog = buildLocationCatalog(centres);
    expect(catalog.totalCentres).toBe(8);
    expect(catalog.comarques.some((c) => c.codi === '13' && c.centres === 3)).toBe(true);
    expect(catalog.districtesByMunicipi['08019']?.map((d) => d.nom)).toEqual(['Eixample', 'Nou Barris']);

    const joined = joinCentresWithAssignacions(centres, assignacions);
    const radiografia = buildTerritoryRadiografia(joined, {
      comarca: null,
      municipi: null,
      districte: null
    });
    expect(radiografia.totalCentres).toBe(8);
    expect(radiografia.centresPublics).toBe(5);
    expect(radiografia.centresPrivats).toBe(3);
    expect(radiografia.perEtapa.map((e) => e.etapa)).toContain('i3');
    expect(radiografia.perEtapa.map((e) => e.etapa)).toContain('cfps');
    expect(
      radiografia.perDemanda.alta +
        radiografia.perDemanda.moderada +
        radiografia.perDemanda.baixa +
        radiografia.perDemanda.sense_oferta
    ).toBe(8);
  });
});
