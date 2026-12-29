import type { RadarService } from '../../application/radarService.js';
import { normalizeCentreCode } from '../../domain/normalizers.js';
import { CURRENT_COURSE } from '../../domain/types.js';
import type { AppConfig } from '../../infrastructure/config.js';
import { parseCentreFilterParams } from './queryParser.js';

export const OFFICIAL_ATTRIBUTION = {
  course: CURRENT_COURSE,
  source: "Generalitat de Catalunya · Departament d'Educació (CC BY 4.0)",
  datasets: ['kvmv-ahh4', '99md-r3rq', 'wjaf-jxmt'],
  disclaimer:
    'Independent unofficial open-source project (CREAWEBES · MIT). Objective supply/demand data only; zero school rankings.'
} as const;

export interface ApiRouteDeps {
  config: AppConfig;
  radarService: RadarService;
}

export interface ApiRouteResult {
  statusCode: number;
  payload: unknown;
  cacheControl?: string | undefined;
}

const CENTRE_DETAIL_PATTERN = /^\/api\/centres\/([^/]+)$/;

function invalidQueryResponse(field: string, message: string): ApiRouteResult {
  return {
    statusCode: 400,
    payload: { error: 'invalid_query_parameter', field, message }
  };
}

/** Handles all read-only `/api/*` REST routes for course `2026/2027`. */
export async function handleApiRoute(
  pathname: string,
  searchParams: URLSearchParams,
  deps: ApiRouteDeps
): Promise<ApiRouteResult> {
  if (pathname === '/api/health') {
    const uptimeSeconds = Math.round(process.uptime());
    const ready = Boolean(deps.radarService);
    if (!ready) {
      return {
        statusCode: 503,
        payload: {
          status: 'degraded',
          service: 'radar-escola-cat',
          course: CURRENT_COURSE,
          uptimeSeconds,
          timestamp: new Date().toISOString()
        }
      };
    }
    return {
      statusCode: 200,
      payload: {
        status: 'ok',
        service: 'radar-escola-cat',
        mode: deps.config.offlineFixtures ? 'fixtures' : 'live',
        course: CURRENT_COURSE,
        uptimeSeconds,
        timestamp: new Date().toISOString()
      }
    };
  }

  if (pathname === '/api/locations') {
    const { catalog, meta } = await deps.radarService.getLocations();
    return {
      statusCode: 200,
      cacheControl: 'public, max-age=300',
      payload: {
        course: CURRENT_COURSE,
        catalog,
        meta,
        attribution: OFFICIAL_ATTRIBUTION
      }
    };
  }

  if (pathname === '/api/centres') {
    const parsed = parseCentreFilterParams(searchParams);
    if (!parsed.ok) return invalidQueryResponse(parsed.field, parsed.error);

    const { total, items, meta } = await deps.radarService.listCentres(parsed.filter);
    return {
      statusCode: 200,
      cacheControl: 'public, max-age=120',
      payload: {
        course: CURRENT_COURSE,
        total,
        count: items.length,
        offset: parsed.filter.offset ?? 0,
        limit: parsed.filter.limit ?? 100,
        items,
        meta,
        attribution: OFFICIAL_ATTRIBUTION
      }
    };
  }

  const detailMatch = pathname.match(CENTRE_DETAIL_PATTERN);
  if (detailMatch && detailMatch[1] !== undefined) {
    let rawCode: string;
    try {
      rawCode = decodeURIComponent(detailMatch[1]);
    } catch {
      return { statusCode: 400, payload: { error: 'invalid_centre_code' } };
    }

    const codiCentre = normalizeCentreCode(rawCode);
    if (!codiCentre) {
      return { statusCode: 400, payload: { error: 'invalid_centre_code' } };
    }

    const { item, meta } = await deps.radarService.getCentreDetail(codiCentre);
    if (!item) {
      return {
        statusCode: 404,
        payload: { error: 'centre_not_found', codiCentre }
      };
    }

    return {
      statusCode: 200,
      cacheControl: 'public, max-age=300',
      payload: {
        course: CURRENT_COURSE,
        item,
        meta,
        attribution: OFFICIAL_ATTRIBUTION
      }
    };
  }

  if (pathname === '/api/radiografia') {
    const parsed = parseCentreFilterParams(searchParams);
    if (!parsed.ok) return invalidQueryResponse(parsed.field, parsed.error);

    const { radiografia, meta } = await deps.radarService.getRadiografia(parsed.filter);
    return {
      statusCode: 200,
      cacheControl: 'public, max-age=120',
      payload: {
        course: CURRENT_COURSE,
        radiografia,
        meta,
        attribution: OFFICIAL_ATTRIBUTION
      }
    };
  }

  return { statusCode: 404, payload: { error: 'not_found' } };
}
