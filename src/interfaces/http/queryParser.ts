import type {
  BoundingBox,
  CentreFilter,
  DemandaNivell,
  EtapaCode,
  NaturalesaCode,
  PreinscripcioEtapa
} from '../../domain/types.js';

export const VALID_NATURALESA = new Set<string>(['public', 'privat']);

export const VALID_DEMANDA = new Set<string>(['alta', 'moderada', 'baixa', 'sense_oferta']);

export const VALID_ETAPES = new Set<string>([
  'i3',
  'infantil',
  'primaria',
  'eso',
  'batxillerat',
  'cfpm',
  'cfps',
  'pfi',
  'cfpb',
  'arts',
  'einf1c',
  'einf2c',
  'epri',
  'batx',
  'ee',
  'idi',
  'adults',
  'altres'
]);

const TEXT_LIMITS = {
  comarca: 80,
  municipi: 80,
  districte: 80,
  q: 120,
  nivell: 10
} as const;

export type ParseFilterResult =
  | { ok: true; filter: CentreFilter }
  | { ok: false; field: string; error: string };

/** Parses a `minLon,minLat,maxLon,maxLat` WGS84 bounding box string. */
export function parseBboxString(raw: string): BoundingBox | null {
  const parts = raw.split(',').map((part) => part.trim());
  if (parts.length !== 4 || parts.some((part) => part.length === 0)) return null;
  const nums = parts.map(Number);
  if (nums.some((value) => !Number.isFinite(value))) return null;
  const [minLon, minLat, maxLon, maxLat] = nums as [number, number, number, number];
  const validRange =
    minLon >= -180 &&
    maxLon <= 180 &&
    minLat >= -90 &&
    maxLat <= 90 &&
    minLon < maxLon &&
    minLat < maxLat;
  return validRange ? [minLon, minLat, maxLon, maxLat] : null;
}

function fail(field: string, error: string): ParseFilterResult {
  return { ok: false, field, error };
}

function parseBoundedInt(
  raw: string,
  field: string,
  min: number,
  max?: number
): { ok: true; value: number } | { ok: false; result: ParseFilterResult } {
  if (!/^-?\d+$/.test(raw)) {
    return { ok: false, result: fail(field, `must be an integer`) };
  }
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num < min || (max !== undefined && num > max)) {
    const range = max !== undefined ? `${min}..${max}` : `>= ${min}`;
    return { ok: false, result: fail(field, `must be in range ${range}`) };
  }
  return { ok: true, value: num };
}

function validateTextFields(
  getRaw: (key: string) => string | undefined,
  filter: CentreFilter
): ParseFilterResult | null {
  for (const field of ['comarca', 'municipi', 'districte', 'q', 'nivell'] as const) {
    const raw = getRaw(field);
    if (raw === undefined) continue;
    const trimmed = raw.trim();
    if (trimmed.length === 0) continue;
    if (trimmed.length > TEXT_LIMITS[field]) {
      return fail(field, `exceeds maximum length of ${TEXT_LIMITS[field]}`);
    }
    filter[field] = trimmed;
  }
  return null;
}

function validateEnumField(
  raw: string | undefined,
  field: string,
  allowed: Set<string>
): { ok: true; value: string | undefined } | { ok: false; result: ParseFilterResult } {
  if (raw === undefined) return { ok: true, value: undefined };
  const normalized = raw.trim().toLowerCase();
  if (normalized.length === 0) return { ok: true, value: undefined };
  if (!allowed.has(normalized)) {
    return { ok: false, result: fail(field, `invalid value '${normalized}'`) };
  }
  return { ok: true, value: normalized };
}

function parseFilterFromGetter(getRaw: (key: string) => string | undefined): ParseFilterResult {
  const filter: CentreFilter = {};

  const textError = validateTextFields(getRaw, filter);
  if (textError) return textError;

  const naturalesa = validateEnumField(getRaw('naturalesa'), 'naturalesa', VALID_NATURALESA);
  if (!naturalesa.ok) return naturalesa.result;
  if (naturalesa.value) filter.naturalesa = naturalesa.value as NaturalesaCode;

  const etapa = validateEnumField(getRaw('etapa'), 'etapa', VALID_ETAPES);
  if (!etapa.ok) return etapa.result;
  if (etapa.value) filter.etapa = etapa.value as PreinscripcioEtapa | EtapaCode;

  const demanda = validateEnumField(getRaw('demanda'), 'demanda', VALID_DEMANDA);
  if (!demanda.ok) return demanda.result;
  if (demanda.value) filter.demanda = demanda.value as DemandaNivell;

  const rawOnlyWithOffer = getRaw('onlyWithOffer')?.trim().toLowerCase();
  if (rawOnlyWithOffer) {
    if (rawOnlyWithOffer === 'true' || rawOnlyWithOffer === '1') filter.onlyWithOffer = true;
    else if (rawOnlyWithOffer === 'false' || rawOnlyWithOffer === '0') filter.onlyWithOffer = false;
    else return fail('onlyWithOffer', 'must be true or false');
  }

  const rawBbox = getRaw('bbox')?.trim();
  if (rawBbox) {
    const bbox = parseBboxString(rawBbox);
    if (!bbox) return fail('bbox', 'expected minLon,minLat,maxLon,maxLat with valid WGS84 bounds');
    filter.bbox = bbox;
  }

  const rawOffset = getRaw('offset')?.trim();
  if (rawOffset) {
    const offset = parseBoundedInt(rawOffset, 'offset', 0);
    if (!offset.ok) return offset.result;
    filter.offset = offset.value;
  }

  const rawLimit = getRaw('limit')?.trim();
  if (rawLimit) {
    const limit = parseBoundedInt(rawLimit, 'limit', 1, 500);
    if (!limit.ok) return limit.result;
    filter.limit = limit.value;
  }

  return { ok: true, filter };
}

/** Validates REST `URLSearchParams` into a typed `CentreFilter`. */
export function parseCentreFilterParams(searchParams: URLSearchParams): ParseFilterResult {
  return parseFilterFromGetter((key) => searchParams.get(key) ?? undefined);
}

/** Validates plain MCP tool argument objects using the exact same rules as REST. */
export function parseCentreFilterRecord(input: Record<string, unknown>): ParseFilterResult {
  const stringified = new Map<string, string>();
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue;
    if (key === 'bbox' && Array.isArray(value)) {
      stringified.set(key, value.map(String).join(','));
      continue;
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      stringified.set(key, String(value));
      continue;
    }
    return fail(key, 'expected string or number value');
  }
  return parseFilterFromGetter((key) => stringified.get(key));
}
