export const CURRENT_COURSE = '2026/2027' as const;

export const DATASET_IDS = {
  centres: 'kvmv-ahh4',
  obligatoria: '99md-r3rq',
  postObligatoria: 'wjaf-jxmt'
} as const;

export const DATASET_COURSES = {
  centres: '2026/2027',
  obligatoria: '2026-2027',
  postObligatoria: '2026/2027'
} as const;

export type DatasetKey = keyof typeof DATASET_IDS;
export type DatasetId = (typeof DATASET_IDS)[DatasetKey];

export type NaturalesaCode = 'public' | 'privat';

export type EtapaCode =
  | 'einf1c'
  | 'einf2c'
  | 'epri'
  | 'eso'
  | 'batx'
  | 'cfpm'
  | 'cfps'
  | 'pfi'
  | 'arts'
  | 'ee'
  | 'idi'
  | 'adults'
  | 'altres';

export type PreinscripcioEtapa =
  | 'i3'
  | 'infantil'
  | 'primaria'
  | 'eso'
  | 'batxillerat'
  | 'cfpm'
  | 'cfps'
  | 'pfi'
  | 'cfpb'
  | 'arts';

export type DemandaNivell = 'alta' | 'moderada' | 'baixa' | 'sense_oferta';

export type DataSourceMode = 'live' | 'cache' | 'stale_cache' | 'fixtures';

export type RawSocrataRow = Record<string, unknown>;

export interface Centre {
  curs: string;
  codiCentre: string;
  denominacioCompleta: string;
  naturalesa: NaturalesaCode;
  nomNaturalesa: string;
  codiTitularitat: string | null;
  nomTitularitat: string | null;
  adreca: string | null;
  codiPostal: string | null;
  telefon: string | null;
  email: string | null;
  url: string | null;
  codiDelegacio: string | null;
  nomDelegacio: string | null;
  codiComarca: string | null;
  nomComarca: string | null;
  codiMunicipi: string | null;
  codiMunicipi6: string | null;
  nomMunicipi: string | null;
  codiDistricte: string | null;
  nomDistricte: string | null;
  nomLocalitat: string | null;
  lat: number | null;
  lon: number | null;
  etapes: EtapaCode[];
}

export type AssignacioOrigin = 'obligatoria' | 'post_obligatoria';

export interface AssignacioRecord {
  curs: string;
  codiCentre: string;
  origin: AssignacioOrigin;
  etapa: PreinscripcioEtapa;
  convocatoria: string | null;
  nomEnsenyament: string;
  regim: string | null;
  torn: string | null;
  nivell: string | null;
  grups: number;
  ofertaInicialPlaces: number;
  placesOfertades: number;
  assignacionsTotal: number;
  assignacions1aOpcio: number;
  assignacionsAltresOpcions: number;
  assignacions2aVolta: number;
  codiComarca: string | null;
  codiMunicipi: string | null;
}

export interface OfertaDemandaSummary {
  grupsTotal: number;
  ofertaInicialPlaces: number;
  placesOfertades: number;
  assignacionsTotal: number;
  assignacions1aOpcio: number;
  assignacionsAltresOpcions: number;
  assignacions2aVolta: number;
  placesVacantsEstimades: number;
  ratio1aOpcioPct: number | null;
  ocupacioTotalPct: number | null;
  demandaNivell: DemandaNivell;
  registres: number;
}

export interface CentreWithDemand {
  centre: Centre;
  assignacions: AssignacioRecord[];
  summary: OfertaDemandaSummary;
}

export type BoundingBox = readonly [minLon: number, minLat: number, maxLon: number, maxLat: number];

export interface CentreFilter {
  comarca?: string | undefined;
  municipi?: string | undefined;
  districte?: string | undefined;
  naturalesa?: NaturalesaCode | undefined;
  etapa?: PreinscripcioEtapa | EtapaCode | undefined;
  nivell?: string | undefined;
  demanda?: DemandaNivell | undefined;
  q?: string | undefined;
  onlyWithOffer?: boolean | undefined;
  bbox?: BoundingBox | undefined;
  offset?: number | undefined;
  limit?: number | undefined;
}

export interface LocationComarca {
  codi: string;
  nom: string;
  centres: number;
}

export interface LocationMunicipi {
  codi: string;
  nom: string;
  codiComarca: string | null;
  nomComarca: string | null;
  centres: number;
}

export interface LocationDistricte {
  codi: string;
  nom: string;
  centres: number;
}

export interface LocationCatalog {
  curs: string;
  totalCentres: number;
  comarques: LocationComarca[];
  municipis: LocationMunicipi[];
  districtesByMunicipi: Record<string, LocationDistricte[]>;
}

export interface EtapaRadiografia {
  etapa: PreinscripcioEtapa;
  centres: number;
  summary: OfertaDemandaSummary;
}

export interface TerritoryRadiografia {
  curs: string;
  scope: {
    comarca: string | null;
    municipi: string | null;
    districte: string | null;
  };
  totalCentres: number;
  centresPublics: number;
  centresPrivats: number;
  summary: OfertaDemandaSummary;
  perEtapa: EtapaRadiografia[];
  perDemanda: Record<DemandaNivell, number>;
}

export interface FetchMetadata {
  datasetId: string;
  source: DataSourceMode;
  fetchedAt: string;
  stale: boolean;
}

export interface SocrataScope {
  codiCentre?: string | undefined;
  codiMunicipi?: string | undefined;
  codiComarca?: string | undefined;
}
