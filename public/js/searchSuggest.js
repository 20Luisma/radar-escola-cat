import { t } from './i18n.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

export function createSearchSuggest({ inputEl, listEl, getContext, onSelect }) {
  let timer = null;
  let controller = null;
  let activeIndex = -1;
  let entries = [];

  function closeList() {
    entries = [];
    activeIndex = -1;
    listEl.replaceChildren();
    listEl.hidden = true;
    inputEl.setAttribute('aria-expanded', 'false');
  }

  function highlightActive() {
    const buttons = listEl.querySelectorAll('.search-suggestion-btn');
    buttons.forEach((btn, idx) => {
      btn.classList.toggle('is-active', idx === activeIndex);
    });
  }

  function render(items, outsideScope, lang) {
    listEl.replaceChildren();
    listEl.setAttribute('aria-label', t(lang, 'suggestAria'));
    entries = items.map((item) => ({ item, outsideScope }));
    activeIndex = -1;

    if (items.length === 0) {
      closeList();
      return;
    }

    items.forEach((item, idx) => {
      const li = el('li', null, null);
      li.setAttribute('role', 'option');
      const btn = el('button', 'search-suggestion-btn', null);
      btn.type = 'button';
      btn.appendChild(el('span', 'search-suggestion-title', item.centre.denominacioCompleta));
      const metaParts = [item.centre.nomMunicipi, item.centre.adreca].filter(Boolean);
      if (metaParts.length > 0) {
        btn.appendChild(el('span', 'search-suggestion-meta', metaParts.join(' · ')));
      }
      if (outsideScope) {
        btn.appendChild(el('span', 'search-suggestion-hint', t(lang, 'suggestAllCatHint')));
      }
      btn.addEventListener('mousedown', (event) => {
        event.preventDefault();
        closeList();
        onSelect(item, outsideScope);
      });
      btn.addEventListener('mouseenter', () => {
        activeIndex = idx;
        highlightActive();
      });
      li.appendChild(btn);
      listEl.appendChild(li);
    });

    listEl.hidden = false;
    inputEl.setAttribute('aria-expanded', 'true');
  }

  async function runQuery() {
    const query = inputEl.value.trim();
    if (query.length < 2) {
      closeList();
      return;
    }
    if (controller) controller.abort();
    controller = new AbortController();

    const ctx = getContext();
    const scoped = new URLSearchParams({ q: query, limit: '8' });
    if (ctx.comarca) scoped.set('comarca', ctx.comarca);
    if (ctx.municipi) scoped.set('municipi', ctx.municipi);
    if (ctx.districte) scoped.set('districte', ctx.districte);
    if (ctx.onlyWithOffer) scoped.set('onlyWithOffer', 'true');

    const hasTerritoryFilter = Boolean(ctx.comarca || ctx.municipi || ctx.districte);

    try {
      const res = await fetch(`/api/centres?${scoped.toString()}`, { signal: controller.signal });
      if (!res.ok) return;
      const data = await res.json();
      if (data.items.length > 0 || !hasTerritoryFilter) {
        render(data.items, false, ctx.lang);
        return;
      }

      const broad = new URLSearchParams({ q: query, limit: '8' });
      if (ctx.onlyWithOffer) broad.set('onlyWithOffer', 'true');
      const broadRes = await fetch(`/api/centres?${broad.toString()}`, { signal: controller.signal });
      if (!broadRes.ok) return;
      const broadData = await broadRes.json();
      render(broadData.items, true, ctx.lang);
    } catch {
      // Aborted or transient network errors keep UI responsive.
    }
  }

  inputEl.addEventListener('input', () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      void runQuery();
    }, 180);
  });

  inputEl.addEventListener('keydown', (event) => {
    if (listEl.hidden || entries.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      activeIndex = (activeIndex + 1) % entries.length;
      highlightActive();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      activeIndex = (activeIndex - 1 + entries.length) % entries.length;
      highlightActive();
    } else if (event.key === 'Enter' && activeIndex >= 0) {
      event.preventDefault();
      const chosen = entries[activeIndex];
      closeList();
      if (chosen) onSelect(chosen.item, chosen.outsideScope);
    } else if (event.key === 'Escape') {
      closeList();
    }
  });

  inputEl.addEventListener('blur', () => {
    window.setTimeout(closeList, 120);
  });

  return { close: closeList };
}
