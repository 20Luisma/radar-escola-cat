import {
  buildLocationCatalog,
  buildTerritoryRadiografia,
  filterCentresWithDemand,
  joinCentresWithAssignacions,
  normalizeSearchText
} from '../domain/analytics.js';
import {
  normalizeCentreCode,
  normalizeCentreRow,
  normalizeObligatoriaRow,
  normalizePostObligatoriaRow
} from '../domain/normalizers.js';
import type {
  AssignacioRecord,
  Centre,
  CentreFilter,
  CentreWithDemand,
  FetchMetadata,
  LocationCatalog,
  SocrataScope,
  TerritoryRadiografia
} from '../domain/types.js';
import type { SocrataClient } from '../infrastructure/socrataClient.js';

export interface RadarDatasetMeta {
  centres: FetchMetadata;
  obligatoria: FetchMetadata;
  postObligatoria: FetchMetadata;
}

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;
const MAX_ASSIGNACIONS_CACHE = 60;

interface DirectoryMemo {
  key: string;
  centres: Centre[];
  catalog: LocationCatalog;
}

interface AssignacionsMemoEntry {
  key: string;
  records: AssignacioRecord[];
}

function buildScopeKey(scope: SocrataScope): string {
  if (scope.codiCentre) return `c:${scope.codiCentre}`;
  if (scope.codiMunicipi) return `m:${scope.codiMunicipi}`;
  if (scope.codiComarca) return `k:${scope.codiComarca}`;
  return 'all';
}

function normalizeCentres(rows: readonly Record<string, unknown>[]): Centre[] {
  const result: Centre[] = [];
  for (const row of rows) {
    const parsed = normalizeCentreRow(row);
    if (parsed) result.push(parsed);
  }
  return result;
}

function normalizeAssignacions(
  obligatoriaRows: readonly Record<string, unknown>[],
  postObligatoriaRows: readonly Record<string, unknown>[]
): AssignacioRecord[] {
  const records: AssignacioRecord[] = [];
  for (const row of obligatoriaRows) {
    const parsed = normalizeObligatoriaRow(row);
    if (parsed) records.push(parsed);
  }
  for (const row of postObligatoriaRows) {
    const parsed = normalizePostObligatoriaRow(row);
    if (parsed) records.push(parsed);
  }
  return records;
}

function resolveScope(centres: readonly Centre[], filter: CentreFilter): SocrataScope {
  if (filter.municipi) {
    const target = normalizeSearchText(filter.municipi);
    const matches = new Set<string>();
    for (const centre of centres) {
      if (!centre.codiMunicipi) continue;
      const byCode = normalizeSearchText(centre.codiMunicipi) === target;
      const byName = centre.nomMunicipi !== null && normalizeSearchText(centre.nomMunicipi) === target;
      if (byCode || byName) matches.add(centre.codiMunicipi);
    }
    if (matches.size === 1) {
      const [codiMunicipi] = matches;
      return { codiMunicipi };
    }
  }
  if (filter.comarca) {
    const target = normalizeSearchText(filter.comarca);
    const matches = new Set<string>();
    for (const centre of centres) {
      if (!centre.codiComarca) continue;
      const byCode = normalizeSearchText(centre.codiComarca) === target;
      const byName = centre.nomComarca !== null && normalizeSearchText(centre.nomComarca) === target;
      if (byCode || byName) matches.add(centre.codiComarca);
    }
    if (matches.size === 1) {
      const [codiComarca] = matches;
      return { codiComarca };
    }
  }
  return {};
}

function clampPagination(offset?: number, limit?: number): { offset: number; limit: number } {
  const safeOffset = typeof offset === 'number' && Number.isFinite(offset) && offset >= 0
    ? Math.floor(offset)
    : 0;
  const safeLimit = typeof limit === 'number' && Number.isFinite(limit) && limit >= 1
    ? Math.min(MAX_LIMIT, Math.floor(limit))
    : DEFAULT_LIMIT;
  return { offset: safeOffset, limit: safeLimit };
}

/**
 * Application service orchestrating directory + pre-enrollment datasets for `2026/2027`.
 */
export class RadarService {
  private directoryMemo: DirectoryMemo | null = null;
  private readonly assignacionsMemo = new Map<string, AssignacionsMemoEntry>();

  constructor(private readonly client: SocrataClient) {}

  private getNormalizedDirectory(directory: {
    rows: readonly Record<string, unknown>[];
    meta: FetchMetadata;
  }): { centres: Centre[]; catalog: LocationCatalog } {
    const key = `${directory.meta.fetchedAt}|${directory.rows.length}`;
    if (this.directoryMemo?.key === key) {
      return this.directoryMemo;
    }
    const centres = normalizeCentres(directory.rows);
    const catalog = buildLocationCatalog(centres);
    this.directoryMemo = { key, centres, catalog };
    return this.directoryMemo;
  }

  private getNormalizedAssignacions(
    scope: SocrataScope,
    obligatoria: { rows: readonly Record<string, unknown>[]; meta: FetchMetadata },
    postObligatoria: { rows: readonly Record<string, unknown>[]; meta: FetchMetadata }
  ): AssignacioRecord[] {
    const scopeKey = buildScopeKey(scope);
    const versionKey = `${obligatoria.meta.fetchedAt}|${obligatoria.rows.length}|${postObligatoria.meta.fetchedAt}|${postObligatoria.rows.length}`;
    const cached = this.assignacionsMemo.get(scopeKey);
    if (cached?.key === versionKey) {
      return cached.records;
    }
    const records = normalizeAssignacions(obligatoria.rows, postObligatoria.rows);
    if (!this.assignacionsMemo.has(scopeKey) && this.assignacionsMemo.size >= MAX_ASSIGNACIONS_CACHE) {
      const oldestKey = this.assignacionsMemo.keys().next().value;
      if (oldestKey !== undefined) {
        this.assignacionsMemo.delete(oldestKey);
      }
    }
    this.assignacionsMemo.set(scopeKey, { key: versionKey, records });
    return records;
  }

  async getLocations(): Promise<{ catalog: LocationCatalog; meta: FetchMetadata }> {
    const directory = await this.client.fetchCentresDirectory();
    const { catalog } = this.getNormalizedDirectory(directory);
    return {
      catalog,
      meta: directory.meta
    };
  }

  private async loadFiltered(filter: CentreFilter): Promise<{
    filtered: CentreWithDemand[];
    meta: RadarDatasetMeta;
  }> {
    const directory = await this.client.fetchCentresDirectory();
    const { centres } = this.getNormalizedDirectory(directory);
    const scope = resolveScope(centres, filter);

    const [obligatoria, postObligatoria] = await Promise.all([
      this.client.fetchObligatoria(scope),
      this.client.fetchPostObligatoria(scope)
    ]);

    const assignacions = this.getNormalizedAssignacions(scope, obligatoria, postObligatoria);
    const joined = joinCentresWithAssignacions(centres, assignacions, filter.etapa, filter.nivell);
    const filtered = filterCentresWithDemand(joined, filter);

    return {
      filtered,
      meta: {
        centres: directory.meta,
        obligatoria: obligatoria.meta,
        postObligatoria: postObligatoria.meta
      }
    };
  }

  async listCentres(filter: CentreFilter = {}): Promise<{
    total: number;
    items: CentreWithDemand[];
    meta: RadarDatasetMeta;
  }> {
    const { filtered, meta } = await this.loadFiltered(filter);
    const { offset, limit } = clampPagination(filter.offset, filter.limit);
    return {
      total: filtered.length,
      items: filtered.slice(offset, offset + limit),
      meta
    };
  }

  async getCentreDetail(codiCentre: string): Promise<{
    item: CentreWithDemand | null;
    meta: FetchMetadata;
  }> {
    const normalizedCode = normalizeCentreCode(codiCentre);
    const directory = await this.client.fetchCentresDirectory();
    if (!normalizedCode) {
      return { item: null, meta: directory.meta };
    }

    const { centres } = this.getNormalizedDirectory(directory);
    const centre = centres.find((entry) => entry.codiCentre === normalizedCode);
    if (!centre) {
      return { item: null, meta: directory.meta };
    }

    const scope: SocrataScope = { codiCentre: normalizedCode };
    const [obligatoria, postObligatoria] = await Promise.all([
      this.client.fetchObligatoria(scope),
      this.client.fetchPostObligatoria(scope)
    ]);
    const assignacions = this.getNormalizedAssignacions(scope, obligatoria, postObligatoria);
    const [item] = joinCentresWithAssignacions([centre], assignacions);
    return { item: item ?? null, meta: directory.meta };
  }

  async getRadiografia(filter: CentreFilter = {}): Promise<{
    radiografia: TerritoryRadiografia;
    meta: RadarDatasetMeta;
  }> {
    const { filtered, meta } = await this.loadFiltered(filter);
    const radiografia = buildTerritoryRadiografia(filtered, {
      comarca: filter.comarca ?? null,
      municipi: filter.municipi ?? null,
      districte: filter.districte ?? null
    });
    return { radiografia, meta };
  }
}
