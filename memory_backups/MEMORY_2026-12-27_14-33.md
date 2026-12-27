# MEMORY.md — Radar Escola CAT

## Contexto General
- **Proyecto:** Radar Escola CAT (`radar-escola-cat`, repo público `https://github.com/20Luisma/radar-escola-cat`, licencia MIT).
- **Ruta local activa:** `/Users/admin/Proyectos/radar-escola-cat` (fuera de iCloud Drive).
- **Puertos locales:** `4192` (app dev/start) y `4193` (Playwright E2E).
- **Producción viva:** **`https://escola.creawebes.com`** (MCP remoto Streamable HTTP en `https://escola.creawebes.com/mcp`, CORS habilitado, certificado Let's Encrypt válido hasta `2027-03-27` con renovación automática).
- **Official MCP Registry:** `io.github.20Luisma/radar-escola-cat@0.1.0` (`status: active`, `isLatest: true` en `registry.modelcontextprotocol.io`).
- **Objetivo:** 4.ª herramienta del póker open-data/MCP de CREAWEBES (*Pulso INE MCP → Radar Vivienda BCN + INCASÒL → Radar Salut CAT → Radar Escola CAT*). Visor público y servidor MCP con **datos oficiales vivos del curso `2026/2027`** de centros educativos, preinscripción obligatoria (`I3`, `Primària`, `ESO`) y post-obligatoria (`Batxillerat`, `FP`) en Catalunya, pensado para portes obertes de febrero y preinscripción de marzo.
- **Líneas rojas legales y éticas:** 0 rankings de colegios, 0 datos personales, 0 login/rastreo, 0 API keys pagas, atribución oficial CC BY 4.0 Generalitat de Catalunya y exención explícita por erratas/omisiones del organismo emisor.

## Arquitectura Técnica
- **Stack:** Node.js `>= 22` LTS en local (VPS actual corre `v20.20.2`, emite `npm warn EBADENGINE` sin afectar ejecución) + TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) + servidor HTTP nativo (`node:http`) + Leaflet `1.9.4` autohospedado vía `/vendor/leaflet/*` + **CA / ES** WCAG 2.1 AA + `/mcp` + `/llms.txt`.
- **Capas implementadas:**
  - **Dominio puro (`src/domain/`):** `types.ts`, `normalizers.ts` (colapsa espacios dobles, normaliza `2026-2027` → `2026/2027`, valida bounds Catalunya ignorando `geo_1`, lee `assginacions_1a_peticio`) y `analytics.ts` (métricas descriptivas sin rankings, join por `codiCentre`, `onlyWithOffer`, orden alfabético A–Z, catálogo territorial y radiografía).
  - **Infraestructura (`src/infrastructure/`):** `config.ts`, `logger.ts`, `cache.ts` (`AtomicDiskCache` SHA-256), `fixtures.ts` (emails `@example.com`), `socrataClient.ts` (anti-inyección SoQL, reintento único 429/5xx, single-flight coalescing, fallback stale) y `rateLimiter.ts` (`60 req/min/IP` con `TRUST_PROXY`).
  - **Aplicación (`src/application/`):** `radarService.ts` (`getLocations`, `listCentres`, `getCentreDetail`, `getRadiografia`).
  - **Interfaces (`src/interfaces/`):** `http/queryParser.ts` (incluye `onlyWithOffer`), `http/apiRouter.ts`, `http/server.ts` (CSP estricta sin `unsafe-inline`, CORS en `/mcp`, `/vendor/leaflet/*` allow-listed, body cap 32 KiB en `/mcp`, HTTP 413/405/429/502), `mcp/mcpHandler.ts` (4 tools de solo lectura), `server.json` (`title`, `websiteUrl`) y `public/llms.txt`.
  - **Frontend modular (`public/`):** `index.html`, `css/{tokens,styles,components}.css`, `js/{i18n,mapView,renderers,app}.js` — cero `innerHTML`, tema claro/oscuro, bilingüe CA/ES, `onlyWithOffer` marcado por defecto, chips de cursos reales de entrada (`I3`, `1r ESO`, `1r Batxillerat`, `1r CFPM`, `1r CFPS`, `Primària`), zoom anti-outliers (`computeFocusBounds`), guía explicativa `#guide-card` bajo el mapa + enlace `#report-error-link` a GitHub Issues.
- **Despliegue oficial:** `bin/deploy.sh` (`--dry-run`, pre-flight, `rsync`, `.env` `chmod 600` con `TRUST_PROXY=true`, PM2 `radar-escola-cat` en `/opt/radar-escola-cat`, puerto `4192`, verificaciones HTTP 200), `.env.deploy.example` y `deploy/nginx-radar-escola-cat.conf.template` (vhost real en `/etc/nginx/sites-available/escola.creawebes.com`). `.env.deploy` local con `chmod 600` ignorado por Git.
- **Datasets oficiales `2026/2027` verificados (CC BY 4.0, auditoría sobre 31.546 filas reales):**
  - `kvmv-ahh4` (`5.428` centros, `2.952` con oferta pública de preinscripción, `0` huérfanos, `20` outliers geográficos en origen, `5` nombres con doble espacio ya saneados). Ignorar `geo_1`, usar `coordenades_geo_x`/`y` y `codi_municipi`.
  - `99md-r3rq` (`24.572` filas obligatoria + Infantil 2n cicle, `curs='2026-2027'` con guión, `codi_municipi_5`).
  - `wjaf-jxmt` (`6.974` filas Batxillerat + FP, typo literal `assginacions_1a_peticio`, `longitud`/`latitud`, `codi_municipi_5`).
  - `259` filas con ampliación excepcional de ratio/NEE (`assignacions > placesOfertades`) y `349` con `places: 0` y `assignacions > 0`; documentado en ficha modal y guía.
  - `8spq-9nx7` (Concerts) excluido en MVP por terminar en `2024-2025`.
- **ADRs:** `docs/adr/ADR-001-arquitectura-radar-escola-cat.md`.

## Estado Actual y Próximos Pasos
- **Estado actual:** MVP completo **en producción** en `https://escola.creawebes.com` (`94f7c85`, publicado en Official MCP Registry como `io.github.20Luisma/radar-escola-cat@0.1.0`), **11 archivos / 35 tests** (`96.01%` stmts · `90.85%` branch · `98.37%` funcs · `98.08%` lines), **6 E2E Playwright Chromium**, **0 CVEs**, **ITV 7/7 `APTO`** y **GitHub Actions CI en verde**.
- **Tags estables:** `v-estable-2026-12-27` en `648ddee` y `v-estable-2026-12-27-prod` tras cierre de documentación y publicación MCP.
- **Próximos pasos:**
  1. Avanzar en `20Luisma/itv-calidad#41` (motor genérico declarativo de invariantes de datos y negocio `itv.invariants.json` + MCP `audit_data_invariants`).
  2. Recoger feedback real de familias, AFAs y docentes antes de portes obertes (febrero 2027) vía `#report-error-link` (GitHub Issues).
  3. Valorar actualización de Node.js en VPS de `v20.20.2` a `v22 LTS` en mantenimiento programado.
  4. Valorar opcional GitHub Release (`v-estable-2026-12-27-prod` / `v1.0.0`).

## Historial de Sesiones
- **2026-12-27 (Sesión 1 — Bootstrap semilla):** Verificación en vivo de esquemas Socrata, `ADR-001`, `LICENSE`, `SECURITY.md`, `public/llms.txt`, arnés ITV 7/7 + CI + hook `pre-push` y creación del repo público `20Luisma/radar-escola-cat`.
- **2026-12-27 (Sesión 2 — Hitos 1 y 2 + Tag):** Issue #1 / PR #2 (`343d325` dominio + caché + SocrataClient + fixtures), Issue #3 / PR #4 (`648ddee` API REST + MCP remoto + `server.json`), tag `v-estable-2026-12-27`.
- **2026-12-27 (Sesión 3 — Hito 3, Deploy VPS, Auditoría real y Pulido UX):**
  - Issue #5 / PR #6 (`5bbe83e`): Leaflet `/vendor/leaflet/*` bajo CSP estricta, UI bilingüe CA/ES WCAG 2.1 AA, modal y E2E Playwright.
  - Issue #7 / PR #8 (`0acb3d8`): single-flight coalescing en `SocrataClient` + `bin/deploy.sh` + `.env.deploy.example` + plantilla Nginx; DNS `escola.creawebes.com` propagado, Nginx + Certbot HTTPS configurados, deploy real en `/opt/radar-escola-cat` (PM2 puerto `4192`) y URL viva sincronizada (`5661bcb`).
  - Issue #9 / PR #10 (`dc3793f`): fix `59.4%%`, `Intl.NumberFormat`, grilla KPI 4 columnas, guía desplegable y chips rápidos.
  - Issue #11 / PR #12 (`a28afd8`): guía movida bajo `.workspace` + botón `Com funciona?`, cuentas transparentes (`Places / Assignades / Lliures`), chips de cursos reales de entrada (`nivell=1`) y zoom anti-outliers (`computeFocusBounds`).
  - Issue #13 / PR #14 (`f17684c`): filtro `onlyWithOffer` en dominio/REST/MCP y checkbox activo por defecto (`2.952` centros con plazas frente a `5.428` totales).
  - Auditoría de invariantes sobre `5.428` centros y `31.546` filas reales `2026/2027` (`0` huérfanos, `0` errores aritméticos) + Issue #15 / PR #16 (`3b36cd6`): limpieza de espacios dobles, nota sobre ampliación de ratio/NEE y `2a volta` en FP, límites explícitos y enlace `#report-error-link`. Redeploy final verificado HTTP 200.
  - Issue #41 abierto en `20Luisma/itv-calidad`: motor genérico declarativo de invariantes de datos y negocio (`itv.invariants.json` + herramienta MCP `audit_data_invariants`).
  - Issue #17 / PR #18 (`94f7c85`): cabeceras CORS en `/mcp`, `server.json` enriquecido (`title`, `websiteUrl`), topic `model-context-protocol`, deploy en producción (`OPTIONS` 204 / `POST initialize` 200) y publicación activa en **Official MCP Registry** (`io.github.20Luisma/radar-escola-cat@0.1.0`, `isLatest: true`).
  - Tag anotado `v-estable-2026-12-27-prod` creado tras cierre de docs y memoria.
