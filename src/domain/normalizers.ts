import {
  CURRENT_COURSE,
  type AssignacioRecord,
  type Centre,
  type EtapaCode,
  type NaturalesaCode,
  type PreinscripcioEtapa,
  type RawSocrataRow
} from './types.js';

const CATALONIA_BOUNDS = {
  minLon: 0.1,
  maxLon: 3.4,
  minLat: 40.4,
  maxLat: 42.95
} as const;

const DIRECT_ETAPA_COLUMNS: ReadonlyArray<readonly [string, EtapaCode]> = [
  ['einf1c', 'einf1c'],
  ['einf2c', 'einf2c'],
  ['epri', 'epri'],
  ['eso', 'eso'],
  ['batx', 'batx'],
  ['cfpm', 'cfpm'],
  ['cfps', 'cfps'],
  ['pfi', 'pfi'],
  ['ee', 'ee'],
  ['idi', 'idi'],
  ['adults', 'adults'],
  ['muse', 'arts'],
  ['dane', 'arts'],
  ['estr', 'altres'],
  ['tegm', 'altres'],
  ['tegs', 'altres']
];

const POST_OBLIGATORIA_PREFIX_MAP: ReadonlyArray<readonly [string, PreinscripcioEtapa]> = [
  ['batxillerat', 'batxillerat'],
  ['cfpm', 'cfpm'],
  ['cfps', 'cfps'],
  ['cfpb', 'cfpb'],
  ['pfi', 'pfi'],
  ['cfam', 'arts'],
  ['cfas', 'arts']
];

function asCleanString(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const trimmed = String(value).replace(/\s+/g, ' ').trim();
  return trimmed.length > 0 ? trimmed : null;
}

function stripDiacriticsLower(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Normalizes official course strings such as `2026-2027` to `2026/2027`. */
export function normalizeCourse(value: unknown): string {
  const raw = asCleanString(value);
  if (!raw) return CURRENT_COURSE;
  const match = raw.match(/^(\d{4})\s*[-/]\s*(\d{4})$/);
  if (match && match[1] && match[2]) {
    return `${match[1]}/${match[2]}`;
  }
  return raw;
}

/** Extracts digits and zero-pads official center codes to 8 digits. */
export function normalizeCentreCode(value: unknown): string | null {
  const raw = asCleanString(value);
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 0 || digits.length > 8) return null;
  return digits.padStart(8, '0');
}

/** Validates and returns a 5-digit municipality code or `null`. */
export function normalizeMunicipiCode(value: unknown): string | null {
  const raw = asCleanString(value);
  if (!raw) return null;
  return /^\d{5}$/.test(raw) ? raw : null;
}

/** Parses non-negative integers safely from Socrata string/numeric cells. */
export function parseNonNegativeInt(value: unknown): number {
  const raw = asCleanString(value);
  if (!raw) return 0;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num);
}

/** Parses WGS84 coordinates enforcing Catalonia geographic bounds. */
export function parseCataloniaCoords(
  lonRaw: unknown,
  latRaw: unknown
): { lat: number | null; lon: number | null } {
  const lonStr = asCleanString(lonRaw);
  const latStr = asCleanString(latRaw);
  if (!lonStr || !latStr) return { lat: null, lon: null };
  const lon = Number(lonStr);
  const lat = Number(latStr);
  const validLon = Number.isFinite(lon) && lon >= CATALONIA_BOUNDS.minLon && lon <= CATALONIA_BOUNDS.maxLon;
  const validLat = Number.isFinite(lat) && lat >= CATALONIA_BOUNDS.minLat && lat <= CATALONIA_BOUNDS.maxLat;
  if (!validLon || !validLat) return { lat: null, lon: null };
  return { lat, lon };
}

/** Accepts only `http:` and `https:` URLs to prevent unsafe URI schemes. */
export function sanitizeWebUrl(raw: unknown): string | null {
  const value = asCleanString(raw);
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Extracts deduplicated stage codes advertised in a `kvmv-ahh4` center row. */
export function extractCentreEtapes(row: RawSocrataRow): EtapaCode[] {
  const seen = new Set<EtapaCode>();
  for (const [column, code] of DIRECT_ETAPA_COLUMNS) {
    if (asCleanString(row[column])) {
      seen.add(code);
    }
  }
  return [...seen];
}

/** Classifies a `99md-r3rq` row into `i3`, `infantil`, `primaria`, or `eso`. */
export function classifyObligatoriaEtapa(nomEnsenyament: string, nivell: string): PreinscripcioEtapa {
  const normalized = stripDiacriticsLower(nomEnsenyament);
  if (normalized.includes('infantil') || normalized.includes('parvulari')) {
    return nivell.trim() === '1' ? 'i3' : 'infantil';
  }
  if (normalized.includes('primaria')) return 'primaria';
  return 'eso';
}

/** Classifies a `wjaf-jxmt` row from its official `convocatoria` label. */
export function classifyPostObligatoriaEtapa(convocatoria: string): PreinscripcioEtapa {
  const normalized = stripDiacriticsLower(convocatoria);
  for (const [prefix, etapa] of POST_OBLIGATORIA_PREFIX_MAP) {
    if (normalized.startsWith(prefix)) return etapa;
  }
  return 'cfpm';
}

function resolveNaturalesa(row: RawSocrataRow): { code: NaturalesaCode; label: string } {
  const codi = asCleanString(row['codi_naturalesa']);
  const nom = asCleanString(row['nom_naturalesa']) ?? '';
  const isPublic = codi === '1' || stripDiacriticsLower(nom).startsWith('pub');
  return isPublic
    ? { code: 'public', label: nom || 'Públic' }
    : { code: 'privat', label: nom || 'Privat' };
}

/**
 * Normalizes a directory row from `kvmv-ahh4`.
 * Explicitly ignores the upstream-corrupted `geo_1` column and uses `coordenades_geo_x/y`.
 */
export function normalizeCentreRow(row: RawSocrataRow): Centre | null {
  const codiCentre = normalizeCentreCode(row['codi_centre']);
  const denominacioCompleta = asCleanString(row['denominaci_completa']);
  if (!codiCentre || !denominacioCompleta) return null;

  const naturalesa = resolveNaturalesa(row);
  const rawDistricte = asCleanString(row['codi_districte_municipal']);
  const codiDistricte = rawDistricte && rawDistricte !== '00' ? rawDistricte : null;
  const coords = parseCataloniaCoords(row['coordenades_geo_x'], row['coordenades_geo_y']);

  return {
    curs: normalizeCourse(row['curs']),
    codiCentre,
    denominacioCompleta,
    naturalesa: naturalesa.code,
    nomNaturalesa: naturalesa.label,
    codiTitularitat: asCleanString(row['codi_titularitat']),
    nomTitularitat: asCleanString(row['nom_titularitat']),
    adreca: asCleanString(row['adre_a']),
    codiPostal: asCleanString(row['codi_postal']),
    telefon: asCleanString(row['tel_fon']),
    email: asCleanString(row['e_mail_centre']),
    url: sanitizeWebUrl(row['url']),
    codiDelegacio: asCleanString(row['codi_delegaci']),
    nomDelegacio: asCleanString(row['nom_delegaci']),
    codiComarca: asCleanString(row['codi_comarca']),
    nomComarca: asCleanString(row['nom_comarca']),
    codiMunicipi: normalizeMunicipiCode(row['codi_municipi']),
    codiMunicipi6: asCleanString(row['codi_municipi_6']),
    nomMunicipi: asCleanString(row['nom_municipi']),
    codiDistricte,
    nomDistricte: codiDistricte ? asCleanString(row['nom_dm']) : null,
    nomLocalitat: asCleanString(row['nom_localitat']),
    lat: coords.lat,
    lon: coords.lon,
    etapes: extractCentreEtapes(row)
  };
}

/** Normalizes a compulsory/Infantil 2n cicle assignment row from `99md-r3rq`. */
export function normalizeObligatoriaRow(row: RawSocrataRow): AssignacioRecord | null {
  const codiCentre = normalizeCentreCode(row['codi_centre']);
  const nomEnsenyament = asCleanString(row['nom_ensenyament']);
  if (!codiCentre || !nomEnsenyament) return null;

  const nivell = asCleanString(row['nivell']);
  return {
    curs: normalizeCourse(row['curs']),
    codiCentre,
    origin: 'obligatoria',
    etapa: classifyObligatoriaEtapa(nomEnsenyament, nivell ?? ''),
    convocatoria: null,
    nomEnsenyament,
    regim: null,
    torn: null,
    nivell,
    grups: parseNonNegativeInt(row['oferta_inicial_grups']),
    ofertaInicialPlaces: parseNonNegativeInt(row['oferta_inicial_places']),
    placesOfertades: parseNonNegativeInt(row['places_ofertades_a_la']),
    assignacionsTotal: parseNonNegativeInt(row['assignacions']),
    assignacions1aOpcio: parseNonNegativeInt(row['assignacions_1a_peticio']),
    assignacionsAltresOpcions: parseNonNegativeInt(row['assignacions_altres_peticions']),
    assignacions2aVolta: 0,
    codiComarca: asCleanString(row['codi_comarca']),
    codiMunicipi: normalizeMunicipiCode(row['codi_municipi_5'])
  };
}

/**
 * Normalizes a post-compulsory (Batxillerat / FP) assignment row from `wjaf-jxmt`.
 * Reads the official upstream typo `assginacions_1a_peticio` with forward-compatible fallback.
 */
export function normalizePostObligatoriaRow(row: RawSocrataRow): AssignacioRecord | null {
  const codiCentre = normalizeCentreCode(row['codi_centre']);
  const nomEnsenyament = asCleanString(row['nom_ensenyament']);
  if (!codiCentre || !nomEnsenyament) return null;

  const convocatoria = asCleanString(row['convocatoria']) ?? '';
  const firstChoiceRaw = row['assginacions_1a_peticio'] ?? row['assignacions_1a_peticio'];

  return {
    curs: normalizeCourse(row['curs']),
    codiCentre,
    origin: 'post_obligatoria',
    etapa: classifyPostObligatoriaEtapa(convocatoria),
    convocatoria: convocatoria || null,
    nomEnsenyament,
    regim: asCleanString(row['r_gim']),
    torn: asCleanString(row['torn']),
    nivell: asCleanString(row['nivell']),
    grups: parseNonNegativeInt(row['nombre_grups']),
    ofertaInicialPlaces: parseNonNegativeInt(row['nombre_places']),
    placesOfertades: parseNonNegativeInt(row['places_ofertades_a_la']),
    assignacionsTotal: parseNonNegativeInt(row['assignacions']),
    assignacions1aOpcio: parseNonNegativeInt(firstChoiceRaw),
    assignacionsAltresOpcions: parseNonNegativeInt(row['assignacions_altres_peticions']),
    assignacions2aVolta: parseNonNegativeInt(row['assignacions_2a_volta_']),
    codiComarca: asCleanString(row['codi_comarca']),
    codiMunicipi: normalizeMunicipiCode(row['codi_municipi_5'])
  };
}
