# MEMORY.md — Radar Escola CAT

## Contexto General
- **Proyecto:** Radar Escola CAT (`radar-escola-cat`, repo público `https://github.com/20Luisma/radar-escola-cat`, licencia MIT).
- **Ruta local activa:** `/Users/admin/Proyectos/radar-escola-cat` (fuera de iCloud Drive).
- **Puertos locales:** `4192` (app dev/start) y `4193` (Playwright E2E). Futuro dominio previsto: `https://escola.creawebes.com`.
- **Objetivo:** 4.ª herramienta del póker open-data/MCP de CREAWEBES (*Pulso INE MCP → Radar Vivienda BCN + INCASÒL → Radar Salut CAT → Radar Escola CAT*). Visor público y servidor MCP con **datos oficiales vivos del curso `2026/2027`** de centros educativos, preinscripción obligatoria (`I3`, `Primària`, `ESO`) y post-obligatoria (`Batxillerat`, `FP`) en Catalunya, pensado para portes obertes de febrero y preinscripción de marzo.
- **Líneas rojas legales y éticas:** 0 rankings de colegios, 0 datos personales, 0 login/rastreo, 0 API keys pagas, atribución oficial CC BY 4.0 Generalitat de Catalunya y exención explícita por erratas/omisiones del organismo emisor.

## Arquitectura Técnica
- **Stack:** Node.js `>= 22` LTS + TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) + servidor HTTP nativo (`node:http`) + 0 nuevas dependencias de runtime + Frontend modular (`public/`) previsto con Leaflet vendored local + **CA / ES** + `/mcp` + `/llms.txt`.
- **Capas implementadas:**
  - **Dominio puro (`src/domain/`):** `types.ts`, `normalizers.ts` y `analytics.ts` (normalización a `2026/2027`, métricas descriptivas sin rankings, join por `codiCentre`, orden alfabético determinista, catálogo territorial y radiografía agregada).
  - **Infraestructura (`src/infrastructure/`):** `config.ts`, `logger.ts`, `cache.ts` (`AtomicDiskCache` SHA-256 con escritura temporal + `rename`), `fixtures.ts` (8 centros offline `2026/2027` con emails `@example.com`), `socrataClient.ts` (validación anti-inyección SoQL, reintento único en 429/5xx, fallback a caché obsoleta) y `rateLimiter.ts` (`SlidingWindowRateLimiter` 60 req/min/IP con soporte `TRUST_PROXY`).
  - **Aplicación (`src/application/`):** `radarService.ts` (`getLocations`, `listCentres` acotado/paginado, `getCentreDetail`, `getRadiografia`).
  - **Interfaces (`src/interfaces/`):** `http/queryParser.ts` (validación compartida REST/MCP), `http/apiRouter.ts` (`/api/health`, `/api/locations`, `/api/centres`, `/api/centres/:codi`, `/api/radiografia`), `http/server.ts` (CSP estricta, body cap 32 KiB en `/mcp`, HTTP 413/405/429/502), `http/index.ts`, `mcp/mcpHandler.ts` (Streamable HTTP JSON-RPC 2.0, 4 tools de solo lectura), `server.json` y `public/llms.txt`.
- **Datasets oficiales `2026/2027` verificados (Socrata `analisi.transparenciacatalunya.cat`, CC BY 4.0, cruce por `codi_centre`):**
  - `kvmv-ahh4` — Directori de centres docents anual (`curs='2026/2027'`). **Aviso:** ignorar `geo_1` (corrupto con enteros sin decimales); usar `coordenades_geo_x` (lon) y `coordenades_geo_y` (lat). Usa `codi_municipi` (5 dígitos).
  - `99md-r3rq` — Assignació de places Preinscripció obligatòria i Infantil 2n cicle (`curs='2026-2027'` con guión). Usa `codi_municipi_5` y `coordenades_geo_x`/`y`.
  - `wjaf-jxmt` — Assignació de places Preinscripció Batxillerat i FP (`curs='2026/2027'`). **Aviso:** columna oficial con typo `assginacions_1a_peticio` (fallback a `assignacions_1a_peticio`), usa `longitud`/`latitud` y `codi_municipi_5`.
  - `8spq-9nx7` (Concerts educatius) **excluido en MVP** porque su último curso publicado es `2024-2025` (evita mezclar años distintos).
- **ADRs:**
  - `docs/adr/ADR-001-arquitectura-radar-escola-cat.md`

## Estado Actual y Próximos Pasos
- **Estado actual:** Hitos 1 y 2 completados y mergeados en `main` (`648ddee`), checkpoint tag **`v-estable-2026-12-27`** pusheado en `origin`.
  - Calidad verificada: **11 archivos / 33 tests** unitarios e integración (**96.05 %** stmts · **90.48 %** branch · **98.33 %** funcs · **98.26 %** lines), **2 E2E Playwright Chromium**, **0 CVEs**, **ITV 7/7 `APTO`** (0 observaciones, checklist 6/6 al 100 %) y **GitHub Actions CI en verde**.
- **Próximos pasos:**
  1. **Hito 3 (próximo Issue):** Mapa Leaflet vendored local + filtros bilingües CA/ES (`I3`, `Primària`, `ESO`, `Batxillerat`, `FP`), titularidad (`Públic` / `Privat`), termómetro de ocupación en 1.ª opción, ficha de centro y radiografía territorial WCAG 2.1 AA + tests E2E completos.
  2. Validación previa a portes obertes de febrero de 2027, despliegue en `https://escola.creawebes.com` (PM2 + Nginx + Certbot HTTPS) y publicación en Official MCP Registry (`server.json`).

## Historial de Sesiones
- **2026-12-27 (Sesión 1 — Bootstrap semilla):** Verificación en vivo de esquemas Socrata (`kvmv-ahh4`, `99md-r3rq`, `wjaf-jxmt`, `8spq-9nx7`), decisión de mantener coherencia temporal **100 % `2026/2027`**, creación de estructura documental, `ADR-001`, `LICENSE`, `SECURITY.md`, `public/llms.txt`, shell HTTP/WCAG AA, tests base, arnés ITV 7/7 + CI + hook `pre-push` y creación del repo público `20Luisma/radar-escola-cat`.
- **2026-12-27 (Sesión 2 — Hito 1 + Hito 2 + Tag estable):**
  - **Issue #1 / PR #2 (`343d325`):** Dominio puro `2026/2027` (`types.ts`, `normalizers.ts`, `analytics.ts`), `AtomicDiskCache`, `fixtures.ts` (emails saneados a `@example.com` tras aviso PII de ITV), `SocrataClient`, `RadarService` y 5 suites unitarias (20/20 tests, ITV 7/7 `APTO`, CI verde).
  - **Issue #3 / PR #4 (`648ddee`):** `SlidingWindowRateLimiter`, `queryParser.ts`, `apiRouter.ts`, `mcpHandler.ts` (Streamable HTTP JSON-RPC 2.0, 4 tools de solo lectura), `server.json`, actualización de `public/llms.txt`, `README.md` y `README.en.md`, más tests unitarios/integración/E2E (33/33 tests, 96.05 % stmts, ITV 7/7 `APTO`, CI verde).
  - **Checkpoint tag:** `v-estable-2026-12-27` creado y pusheado a `origin` tras pasar ITV 7/7 `APTO`.
