[Español] | [English](README.en.md)

# Radar Escola CAT

[![CI](https://github.com/20Luisma/radar-escola-cat/actions/workflows/ci.yml/badge.svg)](https://github.com/20Luisma/radar-escola-cat/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Open Data](https://img.shields.io/badge/Datos%20Oficiales-CC%20BY%204.0-0284c7)](https://analisi.transparenciacatalunya.cat)

Aplicación web pública, open-source y gratuita (**0 cuentas obligatorias, 0 claves de API de pago**) para unificar en un solo mapa los **datos oficiales del curso `2026/2027` de centros educativos, preinscripción escolar (`I3`–`ESO`) y oferta/asignación de Bachillerato y FP en Catalunya**, cruzando fuentes abiertas de **Transparència Catalunya / Departament d'Educació** (CC BY 4.0).

> **Estado actual:** en producción en **https://escola.creawebes.com** (MCP remoto en `https://escola.creawebes.com/mcp`, publicado como `active` en el [Official MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=radar-escola-cat) bajo `io.github.20Luisma/radar-escola-cat@0.1.0`) — dominio puro `2026/2027`, caché JSON atómica, cliente Socrata resiliente con single-flight coalescing, API REST de solo lectura, servidor MCP Streamable HTTP (`POST /mcp` + `server.json`) e interfaz web bilingüe **CA / ES** con **mapa Leaflet autohospedado**, filtros, radiografía territorial, ficha modal y tema claro/oscuro **WCAG 2.1 AA**.

## Arquitectura

```mermaid
flowchart LR
  WEB["Web UI (Leaflet /vendor/leaflet · CA/ES · WCAG AA)"]
  AI["Agentes IA (Streamable HTTP MCP · /mcp)"]
  INT["Interfaces (node:http · apiRouter · mcpHandler · queryParser · CSP)"]
  APP["Aplicación (RadarService · orquestación por codi_centre)"]
  DOM["Dominio Puro (Normalizadores 2026/2027 · Ocupación sin rankings)"]
  INF["Infraestructura (AtomicDiskCache · SocrataClient · RateLimiter · ErrorLogger)"]
  SRC["Fuentes Oficiales (Transparència Catalunya CC BY 4.0)"]

  WEB --> INT
  AI --> INT
  INT --> APP
  APP --> DOM
  APP --> INF
  INF --> SRC
```

## Capacidades principales de la interfaz web (`2026/2027`)

- **Mapa interactivo Leaflet servido en local** (`/vendor/leaflet/*` con lista blanca anti-traversal y CSP estricta sin `unsafe-inline`).
- **Termómetro descriptivo de presión en 1.ª opción** (alta ≥ 90 %, moderada 60–89 %, baja < 60 %, sin oferta inicial) con **cero rankings de centros** y ordenación alfabética A–Z.
- **Filtros en cascada** por comarca, municipio, distrito, etapa (`I3`–`ESO`, `Batxillerat`, `FP`), titularidad (`Públic` / `Privat`), nivel de presión y búsqueda de texto libre.
- **Radiografía agregada y ficha detallada modal** (`max-height: 90vh`, cierre con `Escape`, restauración de foco).
- **Bilingüe CA / ES y tema claro / oscuro** persistidos en `localStorage` bajo cumplimiento **WCAG 2.1 AA**.

## Endpoints REST y servidor MCP remoto (`2026/2027`, solo lectura)

- `GET /api/health` — Estado del servicio, curso (`2026/2027`) y modo (`live` / `fixtures`).
- `GET /api/locations` — Catálogo territorial de comarcas, municipios y distritos.
- `GET /api/centres` — Búsqueda filtrada y paginada en orden alfabético (`comarca`, `municipi`, `districte`, `naturalesa`, `etapa`, `nivell`, `demanda`, `q`, `bbox`, `limit`, `offset`).
- `GET /api/centres/:codi` — Detalle y registros de asignación por `codi_centre`.
- `GET /api/radiografia` — Agregados objetivos por etapa y nivel de demanda.
- `POST /mcp` — Servidor MCP Streamable HTTP (JSON-RPC 2.0, CORS habilitado) con 4 herramientas de solo lectura: `list_locations`, `search_centres`, `get_centre_detail` y `get_territory_radiografia`. Publicado en el [Official MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=radar-escola-cat) como `io.github.20Luisma/radar-escola-cat@0.1.0` ([`server.json`](server.json)).
- `GET /llms.txt` — Resumen legible por máquinas para agentes de IA y buscadores.

## Fuentes oficiales verificadas (`2026/2027`, CC BY 4.0)

- [Directori de centres docents anual (`kvmv-ahh4`)](https://analisi.transparenciacatalunya.cat/d/kvmv-ahh4) — ubicación GPS, titularidad y etapas.
- [Estadística d'assignació de places de Preinscripció obligatòria i Infantil 2n cicle (`99md-r3rq`)](https://analisi.transparenciacatalunya.cat/d/99md-r3rq) — oferta inicial, grupos y asignaciones en 1.ª opción.
- [Estadística d'assignació de places de Preinscripció post-obligatòria Batxillerat i FP (`wjaf-jxmt`)](https://analisi.transparenciacatalunya.cat/d/wjaf-jxmt) — plazas, turno, 1.ª y 2.ª vuelta.

## Ejecución rápida en local (Mac / Linux)

Requisitos: **Node.js >= 22 LTS**.

```bash
git clone https://github.com/20Luisma/radar-escola-cat.git && cd radar-escola-cat && npm ci && npm run build && npm start
```

Abrir en el navegador: `http://127.0.0.1:4192` (`GET /api/health`, `GET /llms.txt`).

## Calidad y pruebas locales

```bash
npm run typecheck && npm run test:coverage && npm run build && npm run test:e2e && npm run audit:deps
```

Variables de entorno documentadas en [`.env.example`](.env.example). Decisiones técnicas en [`docs/adr/`](docs/adr/).

## Despliegue en VPS (Nginx + PM2 + Certbot)

Copia [`.env.deploy.example`](.env.deploy.example) a `.env.deploy` (ignorado por Git, `chmod 600`), instala la plantilla [`deploy/nginx-radar-escola-cat.conf.template`](deploy/nginx-radar-escola-cat.conf.template) y valida con:

```bash
./bin/deploy.sh --dry-run
```

Para desplegar tras validar en local: `./bin/deploy.sh` (ejecuta pre-flight, sincroniza `dist/` y `public/`, reinicia PM2/`systemd` y comprueba HTTP 200 en `/api/health`, `/`, `/llms.txt`, `/api/locations` y `POST /mcp`).

## Aviso legal

Radar Escola CAT es un visor independiente y open-source (CREAWEBES · licencia MIT). No elabora rankings de centros educativos ni sustituye los canales oficiales de preinscripción del Departament d'Educació. Los datos se muestran tal cual los publica la Generalitat de Catalunya (CC BY 4.0); CREAWEBES no se responsabiliza de erratas, omisiones o retrasos en las fuentes de origen.
