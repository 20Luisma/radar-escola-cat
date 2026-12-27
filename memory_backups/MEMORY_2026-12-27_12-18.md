# MEMORY.md — Radar Escola CAT

## Contexto General
- **Proyecto:** Radar Escola CAT (`radar-escola-cat`, repo público `https://github.com/20Luisma/radar-escola-cat`, licencia MIT).
- **Ruta local activa:** `/Users/admin/Proyectos/radar-escola-cat` (fuera de iCloud Drive).
- **Puertos locales:** `4192` (app dev/start) y `4193` (Playwright E2E). Futuro dominio previsto: `https://escola.creawebes.com`.
- **Objetivo:** 4.ª herramienta del póker open-data/MCP de CREAWEBES (*Pulso INE MCP → Radar Vivienda BCN + INCASÒL → Radar Salut CAT → Radar Escola CAT*). Visor público y servidor MCP con **datos oficiales vivos del curso `2026/2027`** de centros educativos, preinscripción obligatoria (`I3`, `Primària`, `ESO`) y post-obligatoria (`Batxillerat`, `FP`) en Catalunya, pensado para portes obertes de febrero y preinscripción de marzo.
- **Líneas rojas legales y éticas:** 0 rankings de colegios, 0 datos personales, 0 login/rastreo, 0 API keys pagas, atribución oficial CC BY 4.0 Generalitat de Catalunya y exención explícita por erratas/omisiones del organismo emisor.

## Arquitectura Técnica
- **Stack:** Node.js `>= 22` LTS + TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) + servidor HTTP nativo (`node:http`) + caché JSON atómica prevista en `storage/.cache/` + Frontend modular (`public/`) con Leaflet vendored local + **CA / ES** + `/mcp` (planificado) + `/llms.txt`.
- **Datasets oficiales `2026/2027` verificados (Socrata `analisi.transparenciacatalunya.cat`, CC BY 4.0, cruce por `codi_centre`):**
  - `kvmv-ahh4` — Directori de centres docents anual (`2026/2027`).
  - `99md-r3rq` — Assignació de places Preinscripció obligatòria i Infantil 2n cicle (`2026/2027`).
  - `wjaf-jxmt` — Assignació de places Preinscripció Batxillerat i FP (`2026/2027`). **Nota crítica:** columna oficial con typo `assginacions_1a_peticio`.
  - `8spq-9nx7` (Concerts educatius) **excluido en MVP** porque su último curso publicado es `2024-2025` (evita mezclar años distintos).
- **ADRs:**
  - `docs/adr/ADR-001-arquitectura-radar-escola-cat.md`

## Estado Actual y Próximos Pasos
- **Estado actual:** Semilla base completada con arnés **ITV 7/7 `APTO`**, CI en GitHub Actions, hook `pre-push`, observabilidad fail-safe (`ErrorLogger` + soporte `SENTRY_DSN`), cabeceras HTTP defensivas, shell web accesible WCAG 2.1 AA, `/api/health`, `/llms.txt`, tests unit/integración/E2E y repo público `20Luisma/radar-escola-cat`.
- **Próximos pasos (abrir workspace `/Users/admin/Proyectos/radar-escola-cat`):**
  1. Implementar dominio puro (`src/domain/`) y normalizadores de `kvmv-ahh4`, `99md-r3rq` y `wjaf-jxmt` (incluyendo manejo del typo `assginacions_1a_peticio`).
  2. Implementar caché JSON atómica SHA-256 + cliente Socrata resiliente con fixtures offline.
  3. Construir endpoints REST (`/api/locations`, `/api/centres`, `/api/radiografia`) y servidor MCP remoto de solo lectura (`/mcp` + `server.json`).
  4. Montar mapa Leaflet local + filtros por etapa (`I3`, `Primària`, `ESO`, `Batxillerat`, `FP`), titularidad (`Públic` / `Privat-concertat`) y termómetro de ocupación en 1.ª opción.
  5. Validar con familias/docentes antes del lanzamiento en febrero de 2027 (portes obertes), desplegar en `https://escola.creawebes.com` y publicar en Official MCP Registry.

## Historial de Sesiones
- **2026-12-27 (Sesión 1 — Bootstrap semilla):** Verificación en vivo de esquemas Socrata (`kvmv-ahh4`, `99md-r3rq`, `wjaf-jxmt`, `8spq-9nx7`), decisión de mantener coherencia temporal **100 % `2026/2027`**, creación de estructura documental, `ADR-001`, `LICENSE`, `SECURITY.md`, `public/llms.txt`, shell HTTP/WCAG AA, tests base, arnés ITV 7/7 + CI + hook `pre-push` y creación del repo público `20Luisma/radar-escola-cat`.
