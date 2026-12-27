# AGENTS.md — Radar Escola CAT

## Identidad y stack
- **Proyecto:** Radar Escola CAT (`radar-escola-cat`, público en GitHub bajo `20Luisma/radar-escola-cat`, licencia MIT).
- **Ubicación local:** `/Users/admin/Proyectos/radar-escola-cat` (fuera de iCloud Drive).
- **Stack:** Node.js `>= 22` LTS + TypeScript estricto (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`) + servidor HTTP nativo (`node:http`) + caché JSON atómica en `storage/.cache/` + Frontend modular (`public/`) con **Leaflet vendored local + OpenStreetMap** + **CA / ES** + `/mcp` + `/llms.txt`.
- **Datasets oficiales `2026/2027` (Socrata `analisi.transparenciacatalunya.cat`, CC BY 4.0, cruce 1-a-1 por `codi_centre`):**
  - `kvmv-ahh4` — Directori de centres docents (`2026/2027`).
  - `99md-r3rq` — Estadística d'assignació de places de Preinscripció obligatòria i Infantil 2n cicle (`2026/2027`).
  - `wjaf-jxmt` — Estadística d'assignació de places post-obligatòria Batxillerat i FP (`2026/2027`). **Aviso de esquema:** la columna oficial tiene el typo literal `assginacions_1a_peticio` (no `assignacions_1a_peticio`).
  - Exclusión deliberada en el MVP: `8spq-9nx7` (Concerts educatius) solo llega hasta `2024-2025`; se mantiene fuera para preservar coherencia temporal 100 % `2026/2027`.
- **Restricciones de dominio:** 0 API keys pagas, 0 login ni rastreo, **0 rankings de colegios** (solo datos objetivos de oferta/demanda y plazas), textos públicos en español neutro estricto (cero voseo) y catalán correcto, blindaje explícito de origen oficial CC BY 4.0 Generalitat de Catalunya, archivos `<= 450` líneas y `<= 75` ramas de decisión.

## Calidad y CI (ITV 7/7)
- `npm run typecheck` — `tsc --noEmit`
- `npm run test:coverage` — Vitest + v8 (`>= 75%` lines/statements/functions, `>= 70%` branches)
- `npm run build` — `tsc -p tsconfig.build.json`
- `npm run test:e2e` — Playwright Chromium (`PORT=4193 OFFLINE_FIXTURES=true`)
- `npm run audit:deps` — `npm audit --audit-level=moderate` (objetivo 0 CVEs)
- Gate obligatorio pre-push: `.githooks/pre-push` (`itv-calidad`) + `.github/workflows/ci.yml`.

## Ejecución local y futuro despliegue
- Local: `npm run build && npm start` -> `http://127.0.0.1:4192` (`/api/health` HTTP 200, `/llms.txt` HTTP 200).
- E2E: puerto `4193` (evita colisión con `radar-salut-cat` en `4190`/`4191`).
- Futuro VPS: `https://escola.creawebes.com` (mismo estándar PM2 + Nginx + Certbot HTTPS con `.env.deploy` local `chmod 600`; nunca desplegar sin aprobación explícita de Martín).

## Protocolo de Relevo Seguro (Handoff)
1. Leer `MEMORY.md`, `AGENTS.md`, `.agents/AGENTS.md` y correr `git status`, `git log --oneline -5` y `git diff` antes de editar.
2. Prohibido `git checkout <commit/tag> -- <archivo>` o rollbacks destructivos sin auditar el diff y pedir permiso explícito.
3. No hardcodear secretos ni URLs de infraestructura; respetar CSP estricta sin `<script>`/`<style>` inline.
