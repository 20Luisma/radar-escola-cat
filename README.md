[Español] | [English](README.en.md)

# Radar Escola CAT

[![CI](https://github.com/20Luisma/radar-escola-cat/actions/workflows/ci.yml/badge.svg)](https://github.com/20Luisma/radar-escola-cat/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Open Data](https://img.shields.io/badge/Datos%20Oficiales-CC%20BY%204.0-0284c7)](https://analisi.transparenciacatalunya.cat)

Aplicación web pública, open-source y gratuita (**0 cuentas obligatorias, 0 claves de API de pago**) para unificar en un solo mapa los **datos oficiales del curso `2026/2027` de centros educativos, preinscripción escolar (`I3`–`ESO`) y oferta/asignación de Bachillerato y FP en Catalunya**, cruzando fuentes abiertas de **Transparència Catalunya / Departament d'Educació** (CC BY 4.0).

> **Estado actual:** semilla base verificada (ITV 7/7 + CI en verde + `/api/health` + `/llms.txt` + shell WCAG 2.1 AA) lista para construir el MVP antes de las jornadas de puertas abiertas de febrero de 2027.

## Arquitectura planificada

```mermaid
flowchart LR
  WEB["Web UI (Leaflet local · CA/ES · WCAG AA)"]
  INT["Interfaces (node:http · API REST · MCP · CSP)"]
  APP["Aplicación (Orquestación por codi_centre)"]
  DOM["Dominio Puro (Normalizadores 2026/2027 · Ocupación)"]
  INF["Infraestructura (JsonDiskCache · SocrataClient · ErrorLogger)"]
  SRC["Fuentes Oficiales (Transparència Catalunya CC BY 4.0)"]

  WEB --> INT
  INT --> APP
  APP --> DOM
  APP --> INF
  INF --> SRC
```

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

## Aviso legal

Radar Escola CAT es un visor independiente y open-source (CREAWEBES · licencia MIT). No elabora rankings de centros educativos ni sustituye los canales oficiales de preinscripción del Departament d'Educació. Los datos se muestran tal cual los publica la Generalitat de Catalunya (CC BY 4.0); CREAWEBES no se responsabiliza de erratas, omisiones o retrasos en las fuentes de origen.
