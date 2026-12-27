export function readStorage(key, fallback) {
  try {
    return window.localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

function readParam(params, key) {
  const val = params.get(key);
  return val ? val.trim() : '';
}

export function readUrlFilters() {
  const params = new URLSearchParams(window.location.search);
  const rawLang = readParam(params, 'lang');
  const rawOffer = params.get('onlyWithOffer');
  let onlyWithOffer = null;
  if (rawOffer !== null) {
    const normalized = rawOffer.trim().toLowerCase();
    onlyWithOffer = normalized !== 'false' && normalized !== '0';
  }
  return {
    comarca: readParam(params, 'comarca'),
    municipi: readParam(params, 'municipi'),
    districte: readParam(params, 'districte'),
    etapa: readParam(params, 'etapa'),
    nivell: readParam(params, 'nivell'),
    naturalesa: readParam(params, 'naturalesa'),
    demanda: readParam(params, 'demanda'),
    q: readParam(params, 'q'),
    centre: readParam(params, 'centre'),
    lang: rawLang === 'es' || rawLang === 'ca' ? rawLang : null,
    onlyWithOffer
  };
}

export function applyUrlFiltersToDom(dom, initial, syncTerritorySelects) {
  if (initial.comarca) {
    dom.comarca.value = initial.comarca;
    syncTerritorySelects();
  }
  if (initial.municipi) {
    dom.municipi.value = initial.municipi;
    syncTerritorySelects();
  }
  if (initial.districte) {
    dom.districte.value = initial.districte;
  }
  if (initial.etapa) dom.etapa.value = initial.etapa;
  if (initial.naturalesa) dom.naturalesa.value = initial.naturalesa;
  if (initial.demanda) dom.demanda.value = initial.demanda;
  if (initial.q) dom.q.value = initial.q;
  if (initial.onlyWithOffer !== null && dom.onlyOffer) {
    dom.onlyOffer.checked = initial.onlyWithOffer;
  }
  return initial.nivell || '';
}

export function syncUrlState(dom, state) {
  const params = new URLSearchParams();
  const pairs = [
    ['comarca', dom.comarca],
    ['municipi', dom.municipi],
    ['districte', dom.districte],
    ['etapa', dom.etapa],
    ['naturalesa', dom.naturalesa],
    ['demanda', dom.demanda],
    ['q', dom.q]
  ];
  for (const [key, input] of pairs) {
    const val = input && typeof input.value === 'string' ? input.value.trim() : '';
    if (val) params.set(key, val);
  }
  if (state.nivell) params.set('nivell', state.nivell);
  if (dom.onlyOffer && !dom.onlyOffer.checked) {
    params.set('onlyWithOffer', 'false');
  }
  const activeCentre = state.activeDetail?.centre?.codiCentre || state.pendingCentre || '';
  if (activeCentre) params.set('centre', activeCentre);
  if (state.lang === 'es') params.set('lang', 'es');

  const query = params.toString();
  const nextPath = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
  const currentPath = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextPath !== currentPath && window.history && typeof window.history.replaceState === 'function') {
    window.history.replaceState(null, '', nextPath);
  }
}

export function buildCentreShareUrl(codiCentre, lang) {
  const params = new URLSearchParams();
  if (codiCentre) params.set('centre', codiCentre);
  if (lang === 'es') params.set('lang', 'es');
  return `${window.location.origin}/?${params.toString()}`;
}

export async function copyTextToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for restricted clipboard permissions.
    }
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.opacity = '0';
  document.body.appendChild(helper);
  helper.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  helper.remove();
  return ok;
}
