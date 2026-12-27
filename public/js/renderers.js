import { buildFreeSeatsBreakdown, formatCourseLabel } from './courseLabels.js';
import { demandLabel, stageLabel, t } from './i18n.js';

function formatNum(value, lang) {
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? '');
  return new Intl.NumberFormat(lang === 'es' ? 'es-ES' : 'ca-ES').format(num);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function clearNode(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function populateSelect(selectEl, options, selectedValue, placeholderLabel) {
  clearNode(selectEl);
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = placeholderLabel;
  selectEl.appendChild(allOpt);

  for (const item of options) {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item.label;
    selectEl.appendChild(opt);
  }
  selectEl.value = options.some((opt) => opt.value === selectedValue) ? selectedValue : '';
}

function createKpiCard(label, value, note) {
  const card = el('article', 'kpi-card');
  card.appendChild(el('div', 'kpi-label', label));
  card.appendChild(el('div', 'kpi-value', value));
  card.appendChild(el('div', 'kpi-note', note));
  return card;
}

export function renderRadiografia(container, radiografia, lang) {
  clearNode(container);
  if (!radiografia) return;

  const { summary, totalCentres, centresPublics, centresPrivats, perDemanda } = radiografia;
  const ratioPct = summary.ratio1aOpcioPct !== null ? `${summary.ratio1aOpcioPct}%` : t(lang, 'notAvailable');
  const occPct = summary.ocupacioTotalPct !== null ? `${summary.ocupacioTotalPct}%` : t(lang, 'notAvailable');

  container.appendChild(
    createKpiCard(
      t(lang, 'kpiCentres'),
      formatNum(totalCentres, lang),
      t(lang, 'kpiCentresNote', {
        pub: formatNum(centresPublics, lang),
        priv: formatNum(centresPrivats, lang)
      })
    )
  );
  container.appendChild(
    createKpiCard(
      t(lang, 'kpiPlaces'),
      formatNum(summary.placesOfertades, lang),
      t(lang, 'kpiPlacesNote', {
        grups: formatNum(summary.grupsTotal, lang),
        vac: formatNum(summary.placesVacantsEstimades, lang)
      })
    )
  );
  container.appendChild(
    createKpiCard(
      t(lang, 'kpiFirstChoice'),
      formatNum(summary.assignacions1aOpcio, lang),
      t(lang, 'kpiFirstChoiceNote', { pct: ratioPct })
    )
  );
  container.appendChild(
    createKpiCard(
      t(lang, 'kpiOccupancy'),
      occPct,
      t(lang, 'kpiOccupancyNote', { total: formatNum(summary.assignacionsTotal, lang) })
    )
  );

  const distCard = el('article', 'kpi-card distribution-card');
  distCard.appendChild(el('div', 'kpi-label', t(lang, 'distTitle')));
  const bar = el('div', 'dist-bar');
  const legend = el('div', 'dist-legend');

  for (const level of ['alta', 'moderada', 'baixa', 'sense_oferta']) {
    const count = perDemanda[level] || 0;
    const share = totalCentres > 0 ? (count / totalCentres) * 100 : 0;
    if (count > 0) {
      const seg = el('div', `dist-seg-${level}`);
      seg.style.width = `${share.toFixed(1)}%`;
      bar.appendChild(seg);
    }
    const legItem = el('span', 'legend-item');
    const dot = el('span', `dot dot-${level}`);
    dot.setAttribute('aria-hidden', 'true');
    legItem.appendChild(dot);
    legItem.appendChild(el('span', null, `${demandLabel(lang, level)}: ${formatNum(count, lang)}`));
    legend.appendChild(legItem);
  }

  distCard.appendChild(bar);
  distCard.appendChild(legend);
  container.appendChild(distCard);
}

export function renderCentresList(container, items, lang, handlers) {
  clearNode(container);
  if (items.length === 0) {
    const emptyBox = el('div', 'empty-state', null);
    emptyBox.appendChild(el('p', null, t(lang, 'emptyResults')));
    if (handlers.canExpandScope && typeof handlers.onExpandScope === 'function') {
      const expandBtn = el('button', 'btn btn-primary empty-state-action', t(lang, 'emptyExpandBtn'));
      expandBtn.id = 'empty-expand-btn';
      expandBtn.type = 'button';
      expandBtn.addEventListener('click', () => handlers.onExpandScope());
      emptyBox.appendChild(expandBtn);
    }
    container.appendChild(emptyBox);
    return;
  }

  for (const item of items) {
    const { centre, summary } = item;
    const card = el('article', 'centre-card');
    const top = el('div', 'centre-card-top');
    const titleWrap = el('div');
    titleWrap.appendChild(el('h3', null, centre.denominacioCompleta));
    const locParts = [centre.codiCentre, centre.nomMunicipi, centre.nomDistricte].filter(Boolean);
    titleWrap.appendChild(el('div', 'centre-sub', locParts.join(' · ')));
    top.appendChild(titleWrap);

    const ownershipBadge = el(
      'span',
      `badge badge-${centre.naturalesa}`,
      centre.naturalesa === 'public' ? t(lang, 'publicLabel') : t(lang, 'privatLabel')
    );
    top.appendChild(ownershipBadge);
    card.appendChild(top);

    const badges = el('div', 'badge-row');
    badges.appendChild(
      el('span', `badge badge-${summary.demandaNivell}`, demandLabel(lang, summary.demandaNivell))
    );
    if (summary.ratio1aOpcioPct !== null) {
      badges.appendChild(el('span', 'badge', `${summary.ratio1aOpcioPct}% 1a`));
    }
    card.appendChild(badges);

    const track = el('div', 'progress-track');
    const fill = el('div', `progress-fill fill-${summary.demandaNivell}`);
    const clampedPct = Math.min(100, Math.max(0, summary.ratio1aOpcioPct ?? 0));
    fill.style.width = `${clampedPct}%`;
    track.appendChild(fill);
    card.appendChild(track);

    const metrics = el('div', 'centre-metrics');
    metrics.appendChild(el('span', null, `${t(lang, 'offeredPreLabel')}: ${formatNum(summary.placesOfertades, lang)}`));
    metrics.appendChild(
      el(
        'span',
        null,
        t(lang, 'assignedInline', {
          total: formatNum(summary.assignacionsTotal, lang),
          first: formatNum(summary.assignacions1aOpcio, lang)
        })
      )
    );
    metrics.appendChild(el('span', null, `${t(lang, 'freeSeatsLabel')}: ${formatNum(summary.placesVacantsEstimades, lang)}`));
    card.appendChild(metrics);

    if (Array.isArray(item.assignacions) && item.assignacions.length > 1) {
      const breakdown = buildFreeSeatsBreakdown(item.assignacions, lang);
      if (breakdown.length > 0) {
        const visible = breakdown.slice(0, 6).map((b) => `${b.label}: ${formatNum(b.free, lang)}`);
        if (breakdown.length > 6) {
          visible.push(t(lang, 'freeBreakdownMore', { n: breakdown.length - 6 }));
        }
        card.appendChild(
          el('p', 'centre-breakdown', `${t(lang, 'freeBreakdownLabel')} ${visible.join(' · ')}`)
        );
      }
    }

    const actions = el('div', 'centre-actions');
    const detailBtn = el('button', 'btn btn-primary', t(lang, 'viewDetailBtn'));
    detailBtn.type = 'button';
    detailBtn.addEventListener('click', () => handlers.onOpenDetail(centre.codiCentre, detailBtn));
    actions.appendChild(detailBtn);

    if (typeof centre.lat === 'number' && typeof centre.lon === 'number') {
      const mapBtn = el('button', 'btn', t(lang, 'focusMapBtn'));
      mapBtn.type = 'button';
      mapBtn.addEventListener('click', () => handlers.onFocusMap(centre.codiCentre));
      actions.appendChild(mapBtn);
    }

    card.appendChild(actions);
    container.appendChild(card);
  }
}

function appendDetailItem(grid, label, value) {
  const item = el('div', 'detail-item');
  item.appendChild(el('strong', null, label));
  item.appendChild(el('span', null, value || t('ca', 'notAvailable')));
  grid.appendChild(item);
}

export function renderCentreDetailBody(container, item, lang) {
  clearNode(container);
  const { centre, assignacions, summary } = item;

  const grid = el('div', 'detail-grid');
  appendDetailItem(grid, t(lang, 'detailCode'), centre.codiCentre);
  appendDetailItem(
    grid,
    t(lang, 'detailOwnership'),
    `${centre.nomNaturalesa}${centre.nomTitularitat ? ` (${centre.nomTitularitat})` : ''}`
  );
  appendDetailItem(
    grid,
    t(lang, 'detailAddress'),
    [centre.adreca, centre.codiPostal].filter(Boolean).join(', ') || t(lang, 'notAvailable')
  );
  appendDetailItem(
    grid,
    t(lang, 'detailTerritory'),
    [centre.nomDistricte, centre.nomMunicipi, centre.nomComarca].filter(Boolean).join(' · ') ||
      t(lang, 'notAvailable')
  );
  appendDetailItem(
    grid,
    t(lang, 'detailContact'),
    [centre.telefon, centre.email].filter(Boolean).join(' · ') || t(lang, 'notAvailable')
  );

  if (centre.url && (centre.url.startsWith('https://') || centre.url.startsWith('http://'))) {
    const webItem = el('div', 'detail-item');
    webItem.appendChild(el('strong', null, t(lang, 'detailWeb')));
    const link = el('a', null, centre.url);
    link.href = centre.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    webItem.appendChild(link);
    grid.appendChild(webItem);
  }
  container.appendChild(grid);

  if (centre.etapes.length > 0) {
    const stagesBlock = el('div');
    stagesBlock.appendChild(el('h3', null, t(lang, 'detailStages')));
    const badges = el('div', 'badge-row');
    for (const code of centre.etapes) {
      badges.appendChild(el('span', 'badge', stageLabel(lang, code)));
    }
    stagesBlock.appendChild(badges);
    container.appendChild(stagesBlock);
  }

  const summaryBlock = el('div');
  summaryBlock.appendChild(el('h3', null, t(lang, 'detailSummaryTitle')));
  const summaryLine = el(
    'p',
    'panel-meta',
    `${t(lang, 'offeredLabel')}: ${summary.placesOfertades} · ${t(lang, 'firstChoiceLabel')}: ${summary.assignacions1aOpcio} · ${t(lang, 'vacantsLabel')}: ${summary.placesVacantsEstimades} · ${demandLabel(lang, summary.demandaNivell)}`
  );
  summaryBlock.appendChild(summaryLine);
  container.appendChild(summaryBlock);

  const tableBlock = el('div');
  tableBlock.appendChild(el('h3', null, t(lang, 'detailTableTitle')));
  if (assignacions.length === 0) {
    tableBlock.appendChild(el('div', 'empty-state', t(lang, 'detailNoRecords')));
    container.appendChild(tableBlock);
    return;
  }

  const wrap = el('div', 'table-wrap');
  const table = el('table', 'assign-table');
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');
  for (const key of ['colEtapa', 'colEnsenyament', 'colNivell', 'colGrups', 'colOferta', 'colAssign', 'colLliures', 'col1a', 'col2a']) {
    headerRow.appendChild(el('th', null, t(lang, key)));
  }
  thead.appendChild(headerRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const rec of assignacions) {
    const tr = document.createElement('tr');
    const free = Math.max(0, rec.placesOfertades - rec.assignacionsTotal);
    tr.appendChild(el('td', null, stageLabel(lang, rec.etapa)));
    tr.appendChild(el('td', null, rec.nomEnsenyament));
    tr.appendChild(el('td', null, formatCourseLabel(rec, lang)));
    tr.appendChild(el('td', null, rec.grups));
    tr.appendChild(el('td', null, rec.placesOfertades));
    tr.appendChild(el('td', null, rec.assignacionsTotal));
    tr.appendChild(el('td', free > 0 ? 'assign-free-cell is-free-positive' : 'assign-free-cell is-free-zero', free));
    tr.appendChild(el('td', null, rec.assignacions1aOpcio));
    tr.appendChild(el('td', null, rec.assignacions2aVolta));
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
  tableBlock.appendChild(wrap);
  tableBlock.appendChild(el('p', 'panel-meta', t(lang, 'detailTableNote')));
  container.appendChild(tableBlock);
}
