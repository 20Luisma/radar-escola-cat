import type {
  AssignacioRecord,
  CentreWithDemand,
  EtapaCode,
  PreinscripcioEtapa
} from './types.js';

const STAGE_EQUIVALENTS: Readonly<Record<string, readonly PreinscripcioEtapa[]>> = {
  infantil: ['i3', 'infantil'],
  einf2c: ['i3', 'infantil'],
  epri: ['primaria'],
  batx: ['batxillerat']
};

const STAGE_ORDER: Readonly<Record<PreinscripcioEtapa, number>> = {
  i3: 1,
  infantil: 2,
  primaria: 3,
  eso: 4,
  batxillerat: 5,
  cfpb: 6,
  pfi: 7,
  cfpm: 8,
  cfps: 9,
  arts: 10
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

/** Matches a pre-enrollment record stage against an etapa filter code. */
export function matchesPreinscripcioStage(
  recordStage: PreinscripcioEtapa,
  filterStage: PreinscripcioEtapa | EtapaCode
): boolean {
  const equivalents = STAGE_EQUIVALENTS[filterStage];
  if (equivalents) return equivalents.includes(recordStage);
  return recordStage === filterStage;
}

/** Orders assignment records chronologically by stage, numeric level, program, and shift. */
export function compareAssignacions(a: AssignacioRecord, b: AssignacioRecord): number {
  const stageDiff = STAGE_ORDER[a.etapa] - STAGE_ORDER[b.etapa];
  if (stageDiff !== 0) return stageDiff;
  const numA = a.nivell !== null && /^\d+$/.test(a.nivell.trim()) ? Number(a.nivell.trim()) : 99;
  const numB = b.nivell !== null && /^\d+$/.test(b.nivell.trim()) ? Number(b.nivell.trim()) : 99;
  if (numA !== numB) return numA - numB;
  const nivellCmp = (a.nivell ?? '').localeCompare(b.nivell ?? '', 'ca');
  if (nivellCmp !== 0) return nivellCmp;
  const ensCmp = a.nomEnsenyament.localeCompare(b.nomEnsenyament, 'ca');
  if (ensCmp !== 0) return ensCmp;
  return (a.torn ?? '').localeCompare(b.torn ?? '', 'ca');
}

/** Token-based tolerant matcher supporting folded double consonants and Catalan apostrophes. */
export function matchesSearchQuery(item: CentreWithDemand, query: string): boolean {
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
