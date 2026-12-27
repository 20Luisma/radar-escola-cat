# ADR-001: Arquitectura base de Radar Escola CAT (100 % curso 2026/2027)

- **Estado:** Aceptado
- **Fecha:** 2026-12-27

## Contexto
Cada febrero comienzan en Catalunya las jornadas de puertas abiertas escolares y en marzo se abre el proceso de preinscripción. Las familias, investigadores y desarrolladores deben consultar hoy tres portales separados de la Generalitat para conocer la ubicación de los centros, la oferta inicial de plazas y la demanda real en primera opción.

Además, la experiencia previa con *Radar Salut CAT* demostró que mezclar series oficiales de años distintos (por ejemplo, `2026` con `2022`) reduce la credibilidad del visor y confunde al usuario final.

## Decisión
1. **Stack ligero y reutilizable:** Node.js `>= 22` LTS, TypeScript estricto, servidor HTTP nativo (`node:http`), caché JSON atómica en disco, Leaflet servido localmente bajo CSP `'self'` estricta, interfaz bilingüe CA/ES WCAG 2.1 AA, API REST y servidor MCP remoto de solo lectura (`/mcp`) más `/llms.txt`.
2. **Solo fuentes vigentes del curso `2026/2027` (CC BY 4.0, cruce por `codi_centre`):**
   - `kvmv-ahh4` — Directori de centres docents anual (`2026/2027`).
   - `99md-r3rq` — Assignació de places Preinscripció obligatòria i Infantil 2n cicle (`2026/2027`).
   - `wjaf-jxmt` — Assignació de places Preinscripció Batxillerat i FP (`2026/2027`), gestionando explícitamente el typo oficial `assginacions_1a_peticio`.
3. **Exclusión deliberada de `8spq-9nx7` (Concerts educatius `2024-2025`):** no se incluirá en la vista principal para evitar mezclar cursos desfasados.
4. **Enfoque descriptivo y neutral:** cero «rankings de colegios»; solo datos objetivos de oferta, asignaciones en primera opción y disponibilidad publicados por la Generalitat de Catalunya, con exención explícita por erratas u omisiones en origen.

## Consecuencias
- **Positivas:** coherencia temporal del 100 % en `2026/2027`, cero costes de API, cero datos personales, arquitectura probada con ITV 7/7 + CI desde el primer commit y máxima utilidad para puertas abiertas y agentes de IA (MCP).
- **Trade-off aceptado:** la financiación de centros concertados queda fuera del MVP mientras la Generalitat no publique la serie `2025-2026` o `2026-2027` en abierto.
