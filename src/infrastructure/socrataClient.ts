import {
  DATASET_COURSES,
  DATASET_IDS,
  type DatasetId,
  type FetchMetadata,
  type RawSocrataRow,
  type SocrataScope
} from '../domain/types.js';
import type { AtomicDiskCache } from './cache.js';
import type { AppConfig } from './config.js';
import { FIXTURE_CENTRES, FIXTURE_OBLIGATORIA, FIXTURE_POST_OBLIGATORIA } from './fixtures.js';
import type { ErrorLogger } from './logger.js';

const SOCRATA_BASE_URL = 'https://analisi.transparenciacatalunya.cat/resource';
const DEFAULT_RETRY_DELAY_MS = 250;
const SCOPE_PATTERNS = {
  codiCentre: /^\d{8}$/,
  codiMunicipi: /^\d{5}$/,
  codiComarca: /^\d{2}$/
} as const;

export interface SocrataFetchResult {
  rows: RawSocrataRow[];
  meta: FetchMetadata;
}

export interface SocrataClientDeps {
  config: AppConfig;
  cache: AtomicDiskCache;
  logger: ErrorLogger;
  fetchImpl?: typeof fetch;
  retryDelayMs?: number;
  cacheTtlMs?: number;
}

function validateScope(scope?: SocrataScope): SocrataScope {
  if (!scope) return {};
  if (scope.codiCentre !== undefined && !SCOPE_PATTERNS.codiCentre.test(scope.codiCentre)) {
    throw new Error('Invalid SoQL scope parameter: codiCentre');
  }
  if (scope.codiMunicipi !== undefined && !SCOPE_PATTERNS.codiMunicipi.test(scope.codiMunicipi)) {
    throw new Error('Invalid SoQL scope parameter: codiMunicipi');
  }
  if (scope.codiComarca !== undefined && !SCOPE_PATTERNS.codiComarca.test(scope.codiComarca)) {
    throw new Error('Invalid SoQL scope parameter: codiComarca');
  }
  return scope;
}

function buildWhereClause(course: string, scope: SocrataScope, municipiColumn: string): string {
  const clauses = [`curs='${course}'`];
  if (scope.codiCentre) clauses.push(`codi_centre='${scope.codiCentre}'`);
  if (scope.codiMunicipi) clauses.push(`${municipiColumn}='${scope.codiMunicipi}'`);
  if (scope.codiComarca) clauses.push(`codi_comarca='${scope.codiComarca}'`);
  return clauses.join(' AND ');
}

function filterFixtureRows(
  rows: readonly RawSocrataRow[],
  scope: SocrataScope,
  municipiColumn: string
): RawSocrataRow[] {
  return rows.filter((row) => {
    if (scope.codiCentre && String(row['codi_centre'] ?? '') !== scope.codiCentre) return false;
    if (scope.codiMunicipi && String(row[municipiColumn] ?? '') !== scope.codiMunicipi) return false;
    if (scope.codiComarca && String(row['codi_comarca'] ?? '') !== scope.codiComarca) return false;
    return true;
  });
}

function shouldRetryStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

/**
 * Resilient Socrata Open Data client with strict SoQL allow-list validation,
 * atomic disk caching, single retry on HTTP 429/5xx, and stale-cache fallback.
 */
export class SocrataClient {
  private readonly config: AppConfig;
  private readonly cache: AtomicDiskCache;
  private readonly logger: ErrorLogger;
  private readonly fetchImpl: typeof fetch;
  private readonly retryDelayMs: number;
  private readonly cacheTtlMs: number | undefined;
  private readonly inFlight = new Map<string, Promise<SocrataFetchResult>>();

  constructor(deps: SocrataClientDeps) {
    this.config = deps.config;
    this.cache = deps.cache;
    this.logger = deps.logger;
    this.fetchImpl = deps.fetchImpl ?? fetch;
    this.retryDelayMs = deps.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.cacheTtlMs = deps.cacheTtlMs;
  }

  async fetchCentresDirectory(): Promise<SocrataFetchResult> {
    return this.queryDataset({
      datasetId: DATASET_IDS.centres,
      course: DATASET_COURSES.centres,
      scope: {},
      municipiColumn: 'codi_municipi',
      limit: 10_000,
      fixtures: FIXTURE_CENTRES
    });
  }

  async fetchObligatoria(scope?: SocrataScope): Promise<SocrataFetchResult> {
    const validated = validateScope(scope);
    return this.queryDataset({
      datasetId: DATASET_IDS.obligatoria,
      course: DATASET_COURSES.obligatoria,
      scope: validated,
      municipiColumn: 'codi_municipi_5',
      limit: 50_000,
      fixtures: FIXTURE_OBLIGATORIA
    });
  }

  async fetchPostObligatoria(scope?: SocrataScope): Promise<SocrataFetchResult> {
    const validated = validateScope(scope);
    return this.queryDataset({
      datasetId: DATASET_IDS.postObligatoria,
      course: DATASET_COURSES.postObligatoria,
      scope: validated,
      municipiColumn: 'codi_municipi_5',
      limit: 50_000,
      fixtures: FIXTURE_POST_OBLIGATORIA
    });
  }

  private async queryDataset(options: {
    datasetId: DatasetId;
    course: string;
    scope: SocrataScope;
    municipiColumn: string;
    limit: number;
    fixtures: readonly RawSocrataRow[];
  }): Promise<SocrataFetchResult> {
    if (this.config.offlineFixtures) {
      return {
        rows: filterFixtureRows(options.fixtures, options.scope, options.municipiColumn),
        meta: {
          datasetId: options.datasetId,
          source: 'fixtures',
          fetchedAt: new Date().toISOString(),
          stale: false
        }
      };
    }

    const whereClause = buildWhereClause(options.course, options.scope, options.municipiColumn);
    const params = {
      $where: whereClause,
      $limit: String(options.limit),
      $order: 'codi_centre ASC'
    };
    const cacheKey = this.cache.buildKey(options.datasetId, params);
    const cached = await this.cache.get<RawSocrataRow[]>(cacheKey, this.cacheTtlMs);
    if (cached.status === 'fresh') {
      return {
        rows: cached.data,
        meta: {
          datasetId: options.datasetId,
          source: 'cache',
          fetchedAt: cached.savedAt,
          stale: false
        }
      };
    }

    const pending = this.inFlight.get(cacheKey);
    if (pending) return pending;

    const url = `${SOCRATA_BASE_URL}/${options.datasetId}.json?${new URLSearchParams(params).toString()}`;
    const requestPromise = (async (): Promise<SocrataFetchResult> => {
      try {
        const rows = await this.fetchWithSingleRetry(url);
        const savedAt = await this.cache.set(cacheKey, rows);
        return {
          rows,
          meta: {
            datasetId: options.datasetId,
            source: 'live',
            fetchedAt: savedAt,
            stale: false
          }
        };
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        if (cached.status === 'stale') {
          this.logger.warn('socrata_stale_fallback', {
            datasetId: options.datasetId,
            error: errorMsg
          });
          return {
            rows: cached.data,
            meta: {
              datasetId: options.datasetId,
              source: 'stale_cache',
              fetchedAt: cached.savedAt,
              stale: true
            }
          };
        }
        this.logger.error('socrata_fetch_failed', {
          datasetId: options.datasetId,
          error: errorMsg
        });
        throw err;
      }
    })().finally(() => {
      this.inFlight.delete(cacheKey);
    });

    this.inFlight.set(cacheKey, requestPromise);
    return requestPromise;
  }

  private async fetchWithSingleRetry(url: string): Promise<RawSocrataRow[]> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await this.fetchImpl(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(this.config.fetchTimeoutMs)
      });
      if (response.ok) {
        const payload: unknown = await response.json();
        if (!Array.isArray(payload)) {
          throw new Error('Unexpected Socrata response shape: expected array');
        }
        return payload as RawSocrataRow[];
      }
      if (attempt === 0 && shouldRetryStatus(response.status)) {
        await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
        continue;
      }
      throw new Error(`Socrata HTTP ${response.status}`);
    }
    throw new Error('Socrata request exhausted retries');
  }
}
