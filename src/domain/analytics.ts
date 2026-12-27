import {
  CURRENT_COURSE,
  type AssignacioRecord,
  type BoundingBox,
  type Centre,
  type CentreFilter,
  type CentreWithDemand,
  type DemandaNivell,
  type EtapaCode,
  type EtapaRadiografia,
  type LocationCatalog,
  type LocationComarca,
  type LocationDistricte,
  type LocationMunicipi,
  type OfertaDemandaSummary,
  type PreinscripcioEtapa,
  type TerritoryRadiografia
} from './types.js';

const STAGE_EQUIVALENTS: Readonly<Record<string, readonly PreinscripcioEtapa[]>> = {
  infantil: ['i3', 'infantil'],
  einf2c: ['i3', 'infantil'],
  epri: ['primaria'],
  batx: ['batxillerat']
};

/** Lowercases, trims, and strips diacritics for consistent search and matching. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function foldSearchTokens(value: string): string {
  return normalizeSearchText(value)
    .replace(/[·.'’,-]/g, ' ')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Classifies first-choice seat pressure purely from official supply/assignment counts. */
export function computeDemandaNivell(
  placesOfertades: number,
  assignacions1aOpcio: number
): DemandaNivell {
  if (placesOfertades <= 0) return 'sense_oferta';
  const ratio = (assignacions1aOpcio / placesOfertades) * 100;
  if (ratio >= 90) return 'alta';
  if (ratio >= 60) return 'moderada';
  return 'baixa';
}

/** Aggregates seat supply and assignment metrics across records. */
export function summarizeAssignacions(records: readonly AssignacioRecord[]): OfertaDemandaSummary {
  let grupsTotal = 0;
  let ofertaInicialPlaces = 0;
  let placesOfertades = 0;
  let assignacionsTotal = 0;
  let assignacions1aOpcio = 0;
  let assignacionsAltresOpcions = 0;
  let assignacions2aVolta = 0;

  for (const record of records) {
    grupsTotal += record.grups;
    ofertaInicialPlaces += record.ofertaInicialPlaces;
    placesOfertades += record.placesOfertades;
    assignacionsTotal += record.assignacionsTotal;
    assignacions1aOpcio += record.assignacions1aOpcio;
    assignacionsAltresOpcions += record.assignacionsAltresOpcions;
    assignacions2aVolta += record.assignacions2aVolta;
  }

  const ratio1aOpcioPct =
    placesOfertades > 0 ? roundOneDecimal((assignacions1aOpcio / placesOfertades) * 100) : null;
  const ocupacioTotalPct =
    placesOfertades > 0 ? roundOneDecimal((assignacionsTotal / placesOfertades) * 100) : null;

  return {
    grupsTotal,
    ofertaInicialPlaces,
    placesOfertades,
    assignacionsTotal,
    assignacions1aOpcio,
    assignacionsAltresOpcions,
    assignacions2aVolta,
    placesVacantsEstimades: Math.max(0, placesOfertades - assignacionsTotal),
    ratio1aOpcioPct,
    ocupacioTotalPct,
    demandaNivell: computeDemandaNivell(placesOfertades, assignacions1aOpcio),
    registres: records.length
  };
}

function matchesPreinscripcioStage(
  recordStage: PreinscripcioEtapa,
  filterStage: PreinscripcioEtapa | EtapaCode
): boolean {
  const equivalents = STAGE_EQUIVALENTS[filterStage];
  if (equivalents) return equivalents.includes(recordStage);
  return recordStage === filterStage;
}

/** Joins directory centers with their assignment records by `codiCentre`. */
export function joinCentresWithAssignacions(
  centres: readonly Centre[],
  assignacions: readonly AssignacioRecord[],
  stageFilter?: PreinscripcioEtapa | EtapaCode,
  nivellFilter?: string
): CentreWithDemand[] {
  const grouped = new Map<string, AssignacioRecord[]>();
  for (const record of assignacions) {
    const existing = grouped.get(record.codiCentre);
    if (existing) {
      existing.push(record);
    } else {
      grouped.set(record.codiCentre, [record]);
    }
  }

  const normalizedNivell = nivellFilter?.trim();
  return centres.map((centre) => {
    const records = grouped.get(centre.codiCentre) ?? [];
    const scopedRecords = records.filter((record) => {
      const stageOk = !stageFilter || matchesPreinscripcioStage(record.etapa, stageFilter);
      const nivellOk = !normalizedNivell || record.nivell === normalizedNivell;
      return stageOk && nivellOk;
    });
    return {
      centre,
      assignacions: scopedRecords,
      summary: summarizeAssignacions(scopedRecords)
    };
  });
}

function matchesTerm(code: string | null, name: string | null, query: string): boolean {
  const target = normalizeSearchText(query);
  if (code && normalizeSearchText(code) === target) return true;
  if (name && normalizeSearchText(name) === target) return true;
  return false;
}

function matchesSearchQuery(item: CentreWithDemand, query: string): boolean {
  const tokens = foldSearchTokens(query).split(' ').filter(Boolean);
  if (tokens.length === 0) return true;
  const { centre, assignacions } = item;
  const rawText = [
    centre.denominacioCompleta,
    centre.codiCentre,
    centre.adreca,
    centre.codiPostal,
    centre.nomMunicipi,
    centre.nomDistricte,
    ...assignacions.map((record) => record.nomEnsenyament)
  ]
    .filter((field): field is string => field !== null)
    .join(' ');
  const haystack = `${foldSearchTokens(rawText)} ${foldSearchTokens(rawText.replace(/['’]/g, ''))}`;
  return tokens.every((token) => haystack.includes(token));
}

function matchesBbox(centre: Centre, bbox: BoundingBox): boolean {
  if (centre.lon === null || centre.lat === null) return false;
  const [minLon, minLat, maxLon, maxLat] = bbox;
  return centre.lon >= minLon && centre.lon <= maxLon && centre.lat >= minLat && centre.lat <= maxLat;
}

function matchesStageFilter(item: CentreWithDemand, stage: PreinscripcioEtapa | EtapaCode): boolean {
  if (item.assignacions.some((record) => matchesPreinscripcioStage(record.etapa, stage))) return true;
  return item.centre.etapes.includes(stage as EtapaCode);
}

/**
 * Filters centers with demand metadata and sorts alphabetically (never by ranking/demand).
 */
export function filterCentresWithDemand(
  items: readonly CentreWithDemand[],
  filter: CentreFilter
): CentreWithDemand[] {
  return items
    .filter((item) => {
      const { centre } = item;
      if (filter.comarca && !matchesTerm(centre.codiComarca, centre.nomComarca, filter.comarca)) {
        return false;
      }
      if (filter.municipi && !matchesTerm(centre.codiMunicipi, centre.nomMunicipi, filter.municipi)) {
        return false;
      }
      if (filter.districte && !matchesTerm(centre.codiDistricte, centre.nomDistricte, filter.districte)) {
        return false;
      }
      if (filter.naturalesa && centre.naturalesa !== filter.naturalesa) return false;
      if (filter.etapa && !matchesStageFilter(item, filter.etapa)) return false;
      if (filter.nivell && item.assignacions.length === 0) return false;
      if (filter.demanda && item.summary.demandaNivell !== filter.demanda) return false;
      if (filter.onlyWithOffer && item.summary.placesOfertades <= 0) return false;
      if (filter.q && !matchesSearchQuery(item, filter.q)) return false;
      if (filter.bbox && !matchesBbox(centre, filter.bbox)) return false;
      return true;
    })
    .sort((a, b) => a.centre.denominacioCompleta.localeCompare(b.centre.denominacioCompleta, 'ca'));
}

/** Builds a sorted territorial catalog (comarques, municipis, districtes) from directory rows. */
export function buildLocationCatalog(centres: readonly Centre[]): LocationCatalog {
  const comarquesMap = new Map<string, LocationComarca>();
  const municipisMap = new Map<string, LocationMunicipi>();
  const districtesMap = new Map<string, Map<string, LocationDistricte>>();

  for (const centre of centres) {
    if (centre.codiComarca && centre.nomComarca) {
      const entry = comarquesMap.get(centre.codiComarca) ?? {
        codi: centre.codiComarca,
        nom: centre.nomComarca,
        centres: 0
      };
      entry.centres += 1;
      comarquesMap.set(centre.codiComarca, entry);
    }

    if (centre.codiMunicipi && centre.nomMunicipi) {
      const entry = municipisMap.get(centre.codiMunicipi) ?? {
        codi: centre.codiMunicipi,
        nom: centre.nomMunicipi,
        codiComarca: centre.codiComarca,
        nomComarca: centre.nomComarca,
        centres: 0
      };
      entry.centres += 1;
      municipisMap.set(centre.codiMunicipi, entry);

      if (centre.codiDistricte && centre.nomDistricte) {
        const inner = districtesMap.get(centre.codiMunicipi) ?? new Map<string, LocationDistricte>();
        const dist = inner.get(centre.codiDistricte) ?? {
          codi: centre.codiDistricte,
          nom: centre.nomDistricte,
          centres: 0
        };
        dist.centres += 1;
        inner.set(centre.codiDistricte, dist);
        districtesMap.set(centre.codiMunicipi, inner);
      }
    }
  }

  const districtesByMunicipi: Record<string, LocationDistricte[]> = {};
  for (const [municipiCode, inner] of districtesMap.entries()) {
    districtesByMunicipi[municipiCode] = [...inner.values()].sort((a, b) =>
      a.nom.localeCompare(b.nom, 'ca')
    );
  }

  return {
    curs: CURRENT_COURSE,
    totalCentres: centres.length,
    comarques: [...comarquesMap.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'ca')),
    municipis: [...municipisMap.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'ca')),
    districtesByMunicipi
  };
}

/** Builds an objective aggregated snapshot across centers, stages, and demand brackets. */
export function buildTerritoryRadiografia(
  items: readonly CentreWithDemand[],
  scope: { comarca: string | null; municipi: string | null; districte: string | null }
): TerritoryRadiografia {
  let centresPublics = 0;
  let centresPrivats = 0;
  const allRecords: AssignacioRecord[] = [];
  const byStage = new Map<PreinscripcioEtapa, { centres: Set<string>; records: AssignacioRecord[] }>();
  const perDemanda: Record<DemandaNivell, number> = {
    alta: 0,
    moderada: 0,
    baixa: 0,
    sense_oferta: 0
  };

  for (const item of items) {
    if (item.centre.naturalesa === 'public') centresPublics += 1;
    else centresPrivats += 1;
    perDemanda[item.summary.demandaNivell] += 1;

    for (const record of item.assignacions) {
      allRecords.push(record);
      const bucket = byStage.get(record.etapa) ?? { centres: new Set<string>(), records: [] };
      bucket.centres.add(item.centre.codiCentre);
      bucket.records.push(record);
      byStage.set(record.etapa, bucket);
    }
  }

  const perEtapa: EtapaRadiografia[] = [...byStage.entries()]
    .map(([etapa, bucket]) => ({
      etapa,
      centres: bucket.centres.size,
      summary: summarizeAssignacions(bucket.records)
    }))
    .sort((a, b) => a.etapa.localeCompare(b.etapa, 'ca'));

  return {
    curs: CURRENT_COURSE,
    scope,
    totalCentres: items.length,
    centresPublics,
    centresPrivats,
    summary: summarizeAssignacions(allRecords),
    perEtapa,
    perDemanda
  };
}
