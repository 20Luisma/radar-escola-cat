const ORD_CA = { 1: '1r', 2: '2n', 3: '3r', 4: '4t', 5: '5è', 6: '6è' };
const ORD_ES = { 1: '1.º', 2: '2.º', 3: '3.º', 4: '4.º', 5: '5.º', 6: '6.º' };

function makeLevelRange(from, to, ageStart, suffixCa, suffixEs) {
  const list = [];
  for (let i = from; i <= to; i += 1) {
    const age = ageStart + (i - from);
    list.push({
      value: String(i),
      ca: `${ORD_CA[i]}${suffixCa} (${age} anys)`,
      es: `${ORD_ES[i]}${suffixEs} (${age} años)`
    });
  }
  return list;
}

const INFANTIL_LEVELS = [
  { value: '1', ca: 'I3 (3 anys)', es: 'I3 (3 años)' },
  { value: '2', ca: 'I4 (4 anys)', es: 'I4 (4 años)' },
  { value: '3', ca: 'I5 (5 anys)', es: 'I5 (5 años)' }
];

const CYCLE_LEVELS = [
  { value: '1', ca: '1r curs', es: '1.er curso' },
  { value: '2', ca: '2n curs', es: '2.º curso' }
];

export const COURSE_OPTIONS_BY_STAGE = {
  infantil: INFANTIL_LEVELS,
  primaria: makeLevelRange(1, 6, 6, '', ''),
  eso: makeLevelRange(1, 4, 12, '', ''),
  batxillerat: makeLevelRange(1, 2, 16, '', ''),
  cfpm: CYCLE_LEVELS,
  cfps: CYCLE_LEVELS,
  cfpb: CYCLE_LEVELS,
  arts: CYCLE_LEVELS
};

function clearSelect(selectEl) {
  while (selectEl.firstChild) {
    selectEl.removeChild(selectEl.firstChild);
  }
}

export function syncCourseSelect(selectEl, etapa, selectedNivell, lang, allLabel) {
  clearSelect(selectEl);
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = allLabel;
  selectEl.appendChild(allOpt);

  const options = COURSE_OPTIONS_BY_STAGE[etapa] || [];
  const locale = lang === 'es' ? 'es' : 'ca';
  for (const item of options) {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item[locale];
    selectEl.appendChild(opt);
  }

  selectEl.disabled = options.length === 0;
  const nextVal = options.some((opt) => opt.value === selectedNivell) ? selectedNivell : '';
  selectEl.value = nextVal;
  return nextVal;
}

function ordinalFor(nivell, lang) {
  const num = Number(nivell);
  const map = lang === 'es' ? ORD_ES : ORD_CA;
  return map[num] || nivell;
}

export function formatCourseLabel(record, lang) {
  const isEs = lang === 'es';
  const nivell = String(record.nivell || '').trim();
  const num = Number(nivell);
  let base = '';

  if (record.etapa === 'i3' || (record.etapa === 'infantil' && num >= 1 && num <= 3)) {
    const age = record.etapa === 'i3' ? 3 : num + 2;
    base = `I${age} (${age} ${isEs ? 'años' : 'anys'})`;
  } else if (record.etapa === 'primaria' && num >= 1 && num <= 6) {
    const age = num + 5;
    base = `${ordinalFor(nivell, lang)} ${isEs ? 'Primaria' : 'Primària'} (${age} ${isEs ? 'años' : 'anys'})`;
  } else if (record.etapa === 'eso' && num >= 1 && num <= 4) {
    const age = num + 11;
    base = `${ordinalFor(nivell, lang)} ESO (${age} ${isEs ? 'años' : 'anys'})`;
  } else if (record.etapa === 'batxillerat' && num >= 1 && num <= 2) {
    const age = num + 15;
    base = `${ordinalFor(nivell, lang)} ${isEs ? 'Bach.' : 'Batx.'} (${age} ${isEs ? 'años' : 'anys'})`;
  } else if (nivell) {
    base = ordinalFor(nivell, lang);
  }

  const parts = [base, record.torn].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : '—';
}

function shortCourseTag(record, lang) {
  const nivell = String(record.nivell || '').trim();
  const num = Number(nivell);
  const ord = ordinalFor(nivell, lang);
  if (record.etapa === 'i3' || (record.etapa === 'infantil' && num >= 1 && num <= 3)) {
    return `I${record.etapa === 'i3' ? 3 : num + 2}`;
  }
  if (record.etapa === 'primaria' && nivell) return `${ord} PRI`;
  if (record.etapa === 'eso' && nivell) return `${ord} ESO`;
  if (record.etapa === 'batxillerat' && nivell) return `${ord} ${lang === 'es' ? 'Bach' : 'Batx'}`;
  if (record.etapa === 'cfpm') return nivell ? `${ord} CFPM` : 'CFPM';
  if (record.etapa === 'cfps') return nivell ? `${ord} CFPS` : 'CFPS';
  if (record.etapa === 'cfpb') return nivell ? `${ord} CFPB` : 'CFPB';
  if (record.etapa === 'pfi') return 'PFI';
  if (record.etapa === 'arts') return nivell ? `${ord} Arts` : 'Arts';
  return record.etapa;
}

export function buildFreeSeatsBreakdown(assignacions, lang) {
  const grouped = new Map();
  for (const rec of assignacions) {
    const free = Math.max(0, (Number(rec.placesOfertades) || 0) - (Number(rec.assignacionsTotal) || 0));
    if (free <= 0) continue;
    const tag = shortCourseTag(rec, lang);
    grouped.set(tag, (grouped.get(tag) || 0) + free);
  }
  return [...grouped.entries()].map(([label, free]) => ({ label, free }));
}
