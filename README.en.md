[Español](README.md) | [English]

# Radar Escola CAT

[![CI](https://github.com/20Luisma/radar-escola-cat/actions/workflows/ci.yml/badge.svg)](https://github.com/20Luisma/radar-escola-cat/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live-escola.creawebes.com-1d4ed8?logo=googlechrome&logoColor=white)](https://escola.creawebes.com)
[![MCP Registry](https://img.shields.io/badge/MCP%20Registry-active%20v0.1.0-0f766e)](https://registry.modelcontextprotocol.io/v0/servers?search=radar-escola-cat)
[![Code ITV](https://img.shields.io/badge/Code%20ITV%207%2F7-PASS-16a34a)](https://github.com/20Luisma/radar-escola-cat/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Open Data](https://img.shields.io/badge/Open%20Data-CC%20BY%204.0-0284c7)](https://analisi.transparenciacatalunya.cat)

Public, open-source, zero-cost web application (**no accounts, no paid API keys**) unifying **official `2026/2027` open data on schools, compulsory pre-enrollment (`I3`–`ESO`), and Baccalaureate/Vocational Training (FP) seat assignments across Catalonia**, powered by **Transparència Catalunya / Departament d'Educació** (CC BY 4.0).

> **Current status:** live in production at **https://escola.creawebes.com** (remote MCP at `https://escola.creawebes.com/mcp`, published as `active` in the [Official MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=radar-escola-cat) as `io.github.20Luisma/radar-escola-cat@0.1.0`) — pure `2026/2027` domain, atomic JSON disk cache, resilient Socrata client with single-flight coalescing, read-only REST API, Streamable HTTP MCP server (`POST /mcp` + `server.json`), and bilingual **CA / ES** web UI featuring a **self-hosted Leaflet map**, filters, territory overview, detail modal, and light/dark **WCAG 2.1 AA** theme.

### Quick Access

| Resource | Direct Link | Description |
| --- | --- | --- |
| **Web App (HTTPS)** | [escola.creawebes.com](https://escola.creawebes.com) | Bilingual interactive viewer (CA / ES) with local Leaflet map |
| **Remote MCP Server** | [`https://escola.creawebes.com/mcp`](https://escola.creawebes.com/mcp) | `streamable-http` transport, read-only, CORS enabled |
| **Official MCP Registry** | [`io.github.20Luisma/radar-escola-cat@0.1.0`](https://registry.modelcontextprotocol.io/v0/servers?search=radar-escola-cat) | `active` listing on `registry.modelcontextprotocol.io` |
| **AI Agents Index** | [escola.creawebes.com/llms.txt](https://escola.creawebes.com/llms.txt) | Machine-readable summary of API routes and MCP tools |

## Architecture

```mermaid
flowchart LR
  WEB["Web UI (Leaflet /vendor/leaflet · CA/ES · WCAG AA)"]
  AI["AI Agents (Streamable HTTP MCP · /mcp)"]
  INT["Interfaces (node:http · apiRouter · mcpHandler · queryParser · CSP)"]
  APP["Application (RadarService · orchestration by codi_centre)"]
  DOM["Pure Domain (2026/2027 Normalizers · Zero-ranking metrics)"]
  INF["Infrastructure (AtomicDiskCache · SocrataClient · RateLimiter · ErrorLogger)"]
  SRC["Official Sources (Transparència Catalunya CC BY 4.0)"]

  WEB --> INT
  AI --> INT
  INT --> APP
  APP --> DOM
  APP --> INF
  INF --> SRC
```

**Key engineering decisions and real problems solved:**
- **Upstream schema normalization:** unifies course formatting (`2026-2027` vs `2026/2027`), handles the literal upstream typo `assginacions_1a_peticio` in Baccalaureate/FP data, discards corrupted `geo_1` fields (using `coordenades_geo_x`/`y`), and collapses internal double spaces in official names.
- **Transparent math with zero rankings:** every card balances `Seats = Assigned + Open`, avoids double-counting FP second-round (`2a volta`) allocations, sorts strictly alphabetically, and explains exceptional ratio/SEN over-assignments.
- **Outlier-resistant map zoom and real offer:** median-based viewport bounds (`computeFocusBounds`) prevent bad upstream coordinates from zooming out the map, and `onlyWithOffer` defaults on to focus on schools with actual pre-enrollment seats.
- **Zero-paid-key resilience:** atomic SHA-256 disk cache, single-flight coalescing in `SocrataClient`, self-hosted Leaflet under strict `'self'` CSP with zero `unsafe-inline`, and **ITV 7/7 `APTO`** verification.

## Key web UI capabilities (`2026/2027`)

- **Self-hosted Leaflet map** (`/vendor/leaflet/*` allow-listed anti-traversal route under strict CSP with zero `unsafe-inline`).
- **Objective first-choice demand thermometer** (high ≥ 90%, moderate 60–89%, low < 60%, no initial offer) with **zero school rankings** and alphabetical A–Z sorting.
- **Cascading filters** by comarca, municipality, district, stage (`I3`–`ESO`, `Batxillerat`, `FP`), ownership (`Public` / `Private`), demand bracket, and free-text search.
- **Territory overview KPIs and accessible detail modal** (`max-height: 90vh`, `Escape` dismissal, focus restoration).
- **Bilingual CA / ES and light / dark theme** persisted in `localStorage` with **WCAG 2.1 AA** compliance.

## REST endpoints & remote MCP server (`2026/2027`, read-only)

- `GET /api/health` — Service status, course (`2026/2027`), and mode (`live` / `fixtures`).
- `GET /api/locations` — Territorial catalog of comarques, municipalities, and districts.
- `GET /api/centres` — Filtered, paginated directory sorted alphabetically (`comarca`, `municipi`, `districte`, `naturalesa`, `etapa`, `nivell`, `demanda`, `q`, `bbox`, `limit`, `offset`).
- `GET /api/centres/:codi` — Center metadata and seat assignment records by `codi_centre`.
- `GET /api/radiografia` — Objective aggregates by stage and demand bracket.
- `POST /mcp` — Streamable HTTP MCP server (JSON-RPC 2.0, CORS enabled) with 4 read-only tools: `list_locations`, `search_centres`, `get_centre_detail`, and `get_territory_radiografia`. Published in the [Official MCP Registry](https://registry.modelcontextprotocol.io/v0/servers?search=radar-escola-cat) as `io.github.20Luisma/radar-escola-cat@0.1.0` ([`server.json`](server.json)).
- `GET /llms.txt` — Machine-readable summary for AI agents and search engines.

**Remote MCP client configuration (`io.github.20Luisma/radar-escola-cat`, manifest in [`server.json`](server.json)):**

```json
{
  "mcpServers": {
    "radar-escola-cat": {
      "url": "https://escola.creawebes.com/mcp"
    }
  }
}
```

## Verified official sources (`2026/2027`, CC BY 4.0)

- [Annual school directory (`kvmv-ahh4`)](https://analisi.transparenciacatalunya.cat/d/kvmv-ahh4) — GPS coordinates, ownership type, and education stages.
- [Compulsory & early-childhood pre-enrollment seat assignments (`99md-r3rq`)](https://analisi.transparenciacatalunya.cat/d/99md-r3rq) — initial seat supply, groups, and first-choice assignments.
- [Post-compulsory Baccalaureate & FP pre-enrollment assignments (`wjaf-jxmt`)](https://analisi.transparenciacatalunya.cat/d/wjaf-jxmt) — seats, shift, first and second rounds.

## Quick local run (Mac / Linux)

Requirements: **Node.js >= 22 LTS**.

```bash
git clone https://github.com/20Luisma/radar-escola-cat.git && cd radar-escola-cat && npm ci && npm run build && npm start
```

Open in your browser: `http://127.0.0.1:4192` (`GET /api/health`, `GET /llms.txt`).

## Local quality & tests

```bash
npm run typecheck && npm run test:coverage && npm run build && npm run test:e2e && npm run audit:deps
```

Environment variables are documented in [`.env.example`](.env.example). Architecture decisions live in [`docs/adr/`](docs/adr/).

## VPS deployment (Nginx + PM2 + Certbot)

Copy [`.env.deploy.example`](.env.deploy.example) to `.env.deploy` (gitignored, `chmod 600`), install [`deploy/nginx-radar-escola-cat.conf.template`](deploy/nginx-radar-escola-cat.conf.template), and validate with:

```bash
./bin/deploy.sh --dry-run
```

Deploy once validated locally: `./bin/deploy.sh` (runs local pre-flight, syncs `dist/` and `public/`, restarts PM2/`systemd`, and verifies HTTP 200 on `/api/health`, `/`, `/llms.txt`, `/api/locations`, and `POST /mcp`).

## Legal notice

Radar Escola CAT is an independent, unofficial open-source project (CREAWEBES · MIT License). It does not rank schools or replace official pre-enrollment channels from the Departament d'Educació. Data is shown as published by Generalitat de Catalunya (CC BY 4.0); CREAWEBES is not responsible for errors, omissions, or delays in upstream sources.
