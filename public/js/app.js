import { syncCourseSelect } from './courseLabels.js';
import { trapModalTabKey } from './focusTrap.js';
import { applyStaticTranslations, t } from './i18n.js';
import { createMapController } from './mapView.js';
import {
  populateSelect,
  renderCentreDetailBody,
  renderCentresList,
  renderRadiografia
} from './renderers.js';
import { createSearchSuggest } from './searchSuggest.js';
import {
  applyUrlFiltersToDom,
  buildCentreShareUrl,
  copyTextToClipboard,
  readStorage,
  readUrlFilters,
  syncUrlState,
  writeStorage
} from './urlState.js';

const PAGE_SIZE = 10;
const initialUrl = readUrlFilters();

const state = {
  lang: initialUrl.lang || (readStorage('radar-escola-lang', 'ca') === 'es' ? 'es' : 'ca'),
  theme: readStorage('radar-escola-theme', 'light') === 'dark' ? 'dark' : 'light',
  mode: 'live',
  catalog: null,
  nivell: '',
  offset: 0,
  total: 0,
  lastItems: [],
  lastRadiografia: null,
  activeDetail: null,
  pendingCentre: initialUrl.centre,
  lastTrigger: null,
  searchTimer: null,
  shareResetTimer: null
};

const dom = {
  health: document.getElementById('health-status'),
  langToggle: document.getElementById('lang-toggle'),
  themeToggle: document.getElementById('theme-toggle'),
  form: document.getElementById('filters-form'),
  comarca: document.getElementById('filter-comarca'),
  municipi: document.getElementById('filter-municipi'),
  districte: document.getElementById('filter-districte'),
  etapa: document.getElementById('filter-etapa'),
  nivell: document.getElementById('filter-nivell'),
  naturalesa: document.getElementById('filter-naturalesa'),
  demanda: document.getElementById('filter-demanda'),
  q: document.getElementById('filter-q'),
  onlyOffer: document.getElementById('filter-only-offer'),
  reset: document.getElementById('filters-reset'),
  stageChips: document.getElementById('stage-chips'),
  kpis: document.getElementById('radiografia-kpis'),
  mapStatus: document.getElementById('map-status'),
  list: document.getElementById('centres-list'),
  resultsCount: document.getElementById('results-count'),
  pagePrev: document.getElementById('page-prev'),
  pageNext: document.getElementById('page-next'),
  pageInfo: document.getElementById('page-info'),
  paginationBar: document.getElementById('pagination-bar'),
  suggestions: document.getElementById('search-suggestions'),
  modal: document.getElementById('centre-modal'),
  modalTitle: document.getElementById('modal-title'),
  modalSubtitle: document.getElementById('modal-subtitle'),
  modalBody: document.getElementById('modal-body'),
  modalShare: document.getElementById('modal-share'),
  modalClose: document.getElementById('modal-close')
};

const mapCtrl = createMapController('map');

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  if (!dom.themeToggle) return;
  const isDark = state.theme === 'dark';
  dom.themeToggle.textContent = t(state.lang, isDark ? 'themeLightLabel' : 'themeDarkLabel');
  dom.themeToggle.setAttribute('aria-label', t(state.lang, isDark ? 'themeLightAria' : 'themeDarkAria'));
}

function updateHealthBadge(ok) {
  if (!dom.health) return;
  dom.health.classList.toggle('is-error', !ok);
  dom.health.textContent = ok
    ? t(state.lang, 'healthActive', { mode: state.mode })
    : t(state.lang, 'healthUnavailable');
}

function syncTerritorySelects() {
  if (!state.catalog) return;
  const c = dom.comarca.value;
  populateSelect(dom.comarca, state.catalog.comarques.map((x) => ({ value: x.codi, label: `${x.nom} (${x.centres})` })), c, t(state.lang, 'allComarques'));
  const muns = c ? state.catalog.municipis.filter((m) => m.codiComarca === c) : state.catalog.municipis;
  populateSelect(dom.municipi, muns.map((m) => ({ value: m.codi, label: `${m.nom} (${m.centres})` })), dom.municipi.value, t(state.lang, 'allMunicipis'));
  const dists = state.catalog.districtesByMunicipi[dom.municipi.value] || [];
  dom.districte.disabled = dists.length === 0;
  populateSelect(dom.districte, dists.map((d) => ({ value: d.codi, label: `${d.nom} (${d.centres})` })), dom.districte.value, t(state.lang, 'allDistrictes'));
}

function buildQueryParams(includePagination) {
  const params = new URLSearchParams();
  for (const [key, input] of [
    ['comarca', dom.comarca],
    ['municipi', dom.municipi],
    ['districte', dom.districte],
    ['etapa', dom.etapa],
    ['naturalesa', dom.naturalesa],
    ['demanda', dom.demanda],
    ['q', dom.q]
  ]) {
    const val = input.value.trim();
    if (val) params.set(key, val);
  }
  if (dom.onlyOffer && dom.onlyOffer.checked) {
    params.set('onlyWithOffer', 'true');
  }
  if (state.nivell) params.set('nivell', state.nivell);
  if (includePagination) {
    params.set('limit', String(PAGE_SIZE));
    params.set('offset', String(state.offset));
  }
  return params;
}

function syncNivellControl() {
  if (!dom.nivell) return;
  state.nivell = syncCourseSelect(dom.nivell, dom.etapa.value, state.nivell, state.lang, t(state.lang, 'allNivells'));
}

function clearScopeFilters() {
  dom.comarca.value = '';
  dom.municipi.value = '';
  dom.districte.value = '';
  dom.etapa.value = '';
  state.nivell = '';
  syncTerritorySelects();
  syncNivellControl();
  syncStageChips();
}

function renderResults() {
  renderRadiografia(dom.kpis, state.lastRadiografia, state.lang);
  const canExpandScope = Boolean(dom.comarca.value || dom.municipi.value || dom.districte.value || dom.etapa.value || state.nivell);
  renderCentresList(dom.list, state.lastItems, state.lang, {
    onFocusMap: (codi) => mapCtrl.focusCentre(codi),
    onOpenDetail: (codi, trigger) => void openCentreModal(codi, trigger),
    canExpandScope,
    onExpandScope: () => {
      clearScopeFilters();
      state.offset = 0;
      void refreshData();
    }
  });

  const { mapped } = mapCtrl.renderMarkers(state.lastItems, state.lang, (codi, trigger) => {
    void openCentreModal(codi, trigger);
  });

  const offlineSuffix = state.mode === 'fixtures' ? t(state.lang, 'mapOfflineNote') : '';
  dom.mapStatus.textContent = `${t(state.lang, 'mapMarkersCount', {
    mapped,
    total: state.lastItems.length
  })}${offlineSuffix}`;
  dom.resultsCount.textContent = t(state.lang, 'resultsCount', { total: state.total });

  const from = state.total === 0 ? 0 : state.offset + 1;
  const to = Math.min(state.total, state.offset + state.lastItems.length);
  dom.pageInfo.textContent = t(state.lang, 'pageInfo', { from, to, total: state.total });
  dom.pagePrev.disabled = state.offset <= 0;
  dom.pageNext.disabled = state.offset + PAGE_SIZE >= state.total;
  if (dom.paginationBar) dom.paginationBar.hidden = state.total <= PAGE_SIZE;
  syncUrlState(dom, state);
}

async function refreshData() {
  const listParams = buildQueryParams(true);
  const radioParams = buildQueryParams(false);
  dom.resultsCount.textContent = t(state.lang, 'loading');

  try {
    const [listRes, radioRes] = await Promise.all([
      fetch(`/api/centres?${listParams.toString()}`),
      fetch(`/api/radiografia?${radioParams.toString()}`)
    ]);
    if (!listRes.ok || !radioRes.ok) throw new Error('API request failed');
    const listData = await listRes.json();
    const radioData = await radioRes.json();
    state.total = listData.total;
    state.lastItems = listData.items;
    state.lastRadiografia = radioData.radiografia;
    renderResults();
  } catch {
    state.total = 0;
    state.lastItems = [];
    state.lastRadiografia = null;
    dom.resultsCount.textContent = t(state.lang, 'errorLoad');
    renderCentresList(dom.list, [], state.lang, { onFocusMap: () => {}, onOpenDetail: () => {} });
  }
}

async function openCentreModal(codiCentre, triggerEl) {
  state.lastTrigger = triggerEl || document.activeElement;
  dom.modal.hidden = false;
  dom.modalTitle.textContent = codiCentre;
  dom.modalSubtitle.textContent = '';
  dom.modalBody.textContent = t(state.lang, 'modalLoading');
  if (dom.modalShare) dom.modalShare.textContent = t(state.lang, 'shareCentreBtn');
  dom.modalClose.focus();
  try {
    const res = await fetch(`/api/centres/${encodeURIComponent(codiCentre)}`);
    state.pendingCentre = '';
    if (res.status === 404) {
      dom.modalBody.textContent = t(state.lang, 'modalNotFound');
      syncUrlState(dom, state);
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.activeDetail = data.item;
    dom.modalTitle.textContent = data.item.centre.denominacioCompleta;
    dom.modalSubtitle.textContent = [data.item.centre.codiCentre, data.item.centre.nomMunicipi]
      .filter(Boolean)
      .join(' · ');
    renderCentreDetailBody(dom.modalBody, data.item, state.lang);
    syncUrlState(dom, state);
  } catch {
    state.pendingCentre = '';
    dom.modalBody.textContent = t(state.lang, 'errorLoad');
    syncUrlState(dom, state);
  }
}

function closeCentreModal() {
  if (dom.modal.hidden) return;
  dom.modal.hidden = true;
  state.activeDetail = null;
  state.pendingCentre = '';
  syncUrlState(dom, state);
  if (state.lastTrigger && typeof state.lastTrigger.focus === 'function') state.lastTrigger.focus();
}

function syncStageChips() {
  if (!dom.stageChips) return;
  const activeStage = dom.etapa.value;
  for (const chip of dom.stageChips.querySelectorAll('button[data-stage]')) {
    const stage = chip.getAttribute('data-stage') || '';
    const nivell = chip.getAttribute('data-nivell') || '';
    chip.setAttribute('aria-pressed', String(stage === activeStage && nivell === state.nivell));
  }
}

function bindEvents() {
  dom.langToggle.addEventListener('click', () => {
    state.lang = state.lang === 'ca' ? 'es' : 'ca';
    writeStorage('radar-escola-lang', state.lang);
    applyStaticTranslations(state.lang);
    applyTheme();
    updateHealthBadge(true);
    syncTerritorySelects();
    syncNivellControl();
    renderResults();
    if (!dom.modal.hidden && state.activeDetail) {
      renderCentreDetailBody(dom.modalBody, state.activeDetail, state.lang);
    }
  });

  dom.themeToggle.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    writeStorage('radar-escola-theme', state.theme);
    applyTheme();
  });

  dom.comarca.addEventListener('change', () => {
    dom.municipi.value = '';
    dom.districte.value = '';
    syncTerritorySelects();
    state.offset = 0;
    void refreshData();
  });

  dom.municipi.addEventListener('change', () => {
    dom.districte.value = '';
    syncTerritorySelects();
    state.offset = 0;
    void refreshData();
  });

  for (const control of [dom.districte, dom.etapa, dom.naturalesa, dom.demanda]) {
    control.addEventListener('change', () => {
      if (control === dom.etapa) {
        state.nivell = '';
        syncNivellControl();
        syncStageChips();
      }
      if (control === dom.demanda && dom.demanda.value === 'sense_oferta' && dom.onlyOffer) {
        dom.onlyOffer.checked = false;
      }
      state.offset = 0;
      void refreshData();
    });
  }

  if (dom.nivell) {
    dom.nivell.addEventListener('change', () => { state.nivell = dom.nivell.value; syncStageChips(); state.offset = 0; void refreshData(); });
  }
  if (dom.onlyOffer) {
    dom.onlyOffer.addEventListener('change', () => {
      state.offset = 0;
      void refreshData();
    });
  }

  if (dom.stageChips) {
    dom.stageChips.addEventListener('click', (event) => {
      const btn = event.target instanceof Element ? event.target.closest('button[data-stage]') : null;
      if (!btn) return;
      dom.etapa.value = btn.getAttribute('data-stage') || '';
      state.nivell = btn.getAttribute('data-nivell') || '';
      syncNivellControl();
      syncStageChips();
      state.offset = 0;
      void refreshData();
    });
  }

  dom.q.addEventListener('input', () => {
    if (state.searchTimer) clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(() => {
      state.offset = 0;
      void refreshData();
    }, 200);
  });

  dom.form.addEventListener('submit', (event) => {
    event.preventDefault();
    state.offset = 0;
    void refreshData();
  });

  dom.reset.addEventListener('click', () => {
    dom.form.reset();
    state.nivell = '';
    syncTerritorySelects();
    syncNivellControl();
    syncStageChips();
    state.offset = 0;
    void refreshData();
  });

  dom.pagePrev.addEventListener('click', () => {
    state.offset = Math.max(0, state.offset - PAGE_SIZE);
    void refreshData();
  });

  dom.pageNext.addEventListener('click', () => {
    if (state.offset + PAGE_SIZE < state.total) {
      state.offset += PAGE_SIZE;
      void refreshData();
    }
  });

  if (dom.modalShare) {
    dom.modalShare.addEventListener('click', async () => {
      const code = state.activeDetail?.centre?.codiCentre || '';
      if (!code || !(await copyTextToClipboard(buildCentreShareUrl(code, state.lang)))) return;
      dom.modalShare.textContent = t(state.lang, 'shareCopied');
      if (state.shareResetTimer) clearTimeout(state.shareResetTimer);
      state.shareResetTimer = setTimeout(() => { dom.modalShare.textContent = t(state.lang, 'shareCentreBtn'); }, 2000);
    });
  }
  dom.modalClose.addEventListener('click', closeCentreModal);
  dom.modal.addEventListener('click', (event) => {
    if (event.target === dom.modal) closeCentreModal();
  });
  document.addEventListener('keydown', (event) => {
    if (dom.modal.hidden) return;
    if (event.key === 'Escape') closeCentreModal();
    else trapModalTabKey(event, dom.modal);
  });
}

async function bootstrap() {
  applyStaticTranslations(state.lang);
  applyTheme();
  syncNivellControl();
  syncStageChips();
  bindEvents();
  if (dom.suggestions) {
    createSearchSuggest({
      inputEl: dom.q,
      listEl: dom.suggestions,
      getContext: () => ({
        lang: state.lang,
        comarca: dom.comarca.value,
        municipi: dom.municipi.value,
        districte: dom.districte.value,
        onlyWithOffer: Boolean(dom.onlyOffer && dom.onlyOffer.checked)
      }),
      onSelect: async (item, outsideScope) => {
        if (outsideScope) clearScopeFilters();
        dom.q.value = item.centre.denominacioCompleta;
        state.offset = 0;
        await refreshData();
        mapCtrl.focusCentre(item.centre.codiCentre);
      }
    });
  }

  try {
    const healthRes = await fetch('/api/health');
    if (!healthRes.ok) throw new Error(`HTTP ${healthRes.status}`);
    const healthData = await healthRes.json();
    state.mode = healthData.mode || 'live';
    updateHealthBadge(true);
    mapCtrl.setLiveTiles(state.mode === 'live');
  } catch {
    updateHealthBadge(false);
    mapCtrl.setLiveTiles(false);
  }

  try {
    const locRes = await fetch('/api/locations');
    if (locRes.ok) {
      const locData = await locRes.json();
      state.catalog = locData.catalog;
      syncTerritorySelects();
    }
  } catch {
    // Territory dropdowns stay empty if directory fails to load.
  }
  state.nivell = applyUrlFiltersToDom(dom, initialUrl, syncTerritorySelects);
  syncNivellControl();
  syncStageChips();
  await refreshData();
  if (initialUrl.centre) await openCentreModal(initialUrl.centre, dom.modalClose);
  mapCtrl.invalidateSize();
}

void bootstrap();
