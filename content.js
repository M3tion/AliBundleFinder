(() => {
  'use strict';

  const api = typeof browser !== 'undefined' ? browser : chrome;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // Translated UI text (see _locales/). Falls back to the key if a message is missing.
  const t = (key, ...subs) => api.i18n.getMessage(key, subs.map(String)) || key;

  // Lowercase text keywords that mark a card as a bundle (multilingual).
  // The main signal is the card's link, which points to a "BundleDeals" page
  // for bundle products. Users can add more keywords from the popup.
  const DEFAULT_KEYWORDS = [
    'bundle deals', 'bundle deal', 'bundle-angebote',
    'offerte combinate', 'offerta combinata', 'offerte bundle',
    'ofertas combinadas', 'offres groupées'
  ];

  const PRODUCT_SEL = 'a[href*="/item/"], a[href*="bundle" i]';
  const STYLE_ID = 'abf-style';
  const BANNER_ID = 'abf-banner';
  const OVERLAY_ID = 'abf-overlay';
  const HIDE_ATTR = 'data-abf-hide';

  let enabled = true;   // hide non-bundle products on the page
  let pages = 5;        // how many pages to load when sorting
  let keywords = DEFAULT_KEYWORDS.slice();
  let showAll = false;
  let busy = false;
  let progressText = '';
  let lastItems = null;
  const knownGrids = new WeakSet();
  let timer = null;

  // ---------- settings ----------
  async function loadSettings() {
    const s = await api.storage.local.get({ enabled: true, extraKeywords: '', pages: 5 });
    enabled = s.enabled;
    pages = Math.min(10, Math.max(1, parseInt(s.pages, 10) || 5));
    const extra = String(s.extraKeywords || '')
      .split('\n').map(k => k.trim().toLowerCase()).filter(Boolean);
    keywords = DEFAULT_KEYWORDS.concat(extra);
  }

  // ---------- card detection ----------
  function isSearchPage() {
    const p = location.pathname;
    return /wholesale/i.test(p) || /^\/af\//.test(p) ||
      new URLSearchParams(location.search).has('SearchText');
  }

  function idOf(a) {
    const m = (a.getAttribute('href') || '').match(/\d{10,}/);
    return m ? m[0] : null;
  }

  // Walks up from a link to its product card: the direct child of a container
  // that has at least 4 children with different products. This does not depend
  // on CSS class names, which AliExpress changes often.
  function getCard(a) {
    let el = a;
    while (el.parentElement && el.parentElement !== document.body) {
      const parent = el.parentElement;
      if (knownGrids.has(parent)) return el;
      const ids = new Set();
      for (const child of parent.children) {
        const links = child.matches(PRODUCT_SEL) ? [child] : child.querySelectorAll(PRODUCT_SEL);
        for (const l of links) {
          const id = idOf(l);
          if (id) { ids.add(id); break; }
        }
      }
      if (ids.size >= 4) { knownGrids.add(parent); return el; }
      el = parent;
    }
    return null;
  }

  function findCards() {
    const cards = new Set();
    document.querySelectorAll(PRODUCT_SEL).forEach(a => {
      const c = getCard(a);
      if (c) cards.add(c);
    });
    return cards;
  }

  function isBundle(card) {
    if (card.matches('a[href]') && /bundle/i.test(card.href)) return true;
    for (const a of card.querySelectorAll('a[href]')) {
      if (/bundle/i.test(a.href)) return true;
    }
    const text = (card.textContent || '').toLowerCase();
    return keywords.some(k => text.includes(k));
  }

  // ---------- data extraction from a card ----------
  function titleOf(card) {
    const h = card.querySelector('h1,h2,h3,h4,[role="heading"]');
    if (h && h.textContent.trim().length > 10) return h.textContent.trim();
    for (const img of card.querySelectorAll('img[alt]')) {
      if (img.alt.trim().length > 15) return img.alt.trim();
    }
    let best = '';
    card.querySelectorAll('*').forEach(e => {
      if (e.children.length === 0) {
        const txt = (e.textContent || '').trim();
        if (txt.length > best.length) best = txt;
      }
    });
    return best;
  }

  function extractItem(card) {
    const links = (card.matches('a[href]') ? [card] : []).concat([...card.querySelectorAll('a[href]')]);
    const link = links.find(l => /bundle/i.test(l.href)) ||
                 links.find(l => /\/item\//.test(l.href)) || links[0];
    const text = (card.innerText || card.textContent || '').replace(/\s+/g, ' ').trim();
    const price = ABF.findPrice(text);
    const ship = ABF.findShipping(text);
    let img = '';
    const im = card.querySelector('img');
    if (im) img = im.currentSrc || im.src || im.getAttribute('data-src') || '';
    if (img.startsWith('//')) img = location.protocol + img;
    if (!/^https?:/.test(img)) img = '';
    return {
      id: link ? idOf(link) : null,
      href: link ? link.href : '',
      title: titleOf(card),
      img,
      price: price ? price.value : null,
      priceRaw: price ? price.raw : '',
      shipping: ship ? ship.value : null,
      shippingRaw: ship ? ship.raw : '',
      bundle: isBundle(card)
    };
  }

  // ---------- scrape mode (background tab opened by the extension) ----------
  async function scrapeMode() {
    const start = Date.now();
    let last = -1, stable = 0;
    // Scroll down until the number of cards stops changing (lazy loading)
    while (Date.now() - start < 30000) {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await sleep(800);
      const n = findCards().size;
      if (n > 0 && n === last) { if (++stable >= 3) break; } else stable = 0;
      last = n;
    }
    const items = [], seen = new Set();
    findCards().forEach(card => {
      const it = extractItem(card);
      const key = it.id || it.href;
      if (it.href && !seen.has(key)) { seen.add(key); items.push(it); }
    });
    api.runtime.sendMessage({ type: 'scrapeResult', items });
  }

  // ---------- styles ----------
  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = `
      [${HIDE_ATTR}] { display: none !important; }
      #${BANNER_ID} {
        position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
        background: #1f1f1f; color: #fff; font: 13px/1.4 system-ui, sans-serif;
        padding: 8px 12px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,.35);
        display: flex; flex-direction: column; gap: 6px; max-width: 280px;
      }
      #${BANNER_ID} .abf-row { display: flex; gap: 6px; flex-wrap: wrap; }
      #${BANNER_ID} button, #${OVERLAY_ID} button {
        background: #e62e04; color: #fff; border: 0; border-radius: 6px;
        padding: 4px 10px; cursor: pointer; font: inherit;
      }
      #${BANNER_ID} button:disabled { opacity: .6; cursor: default; }
      #${OVERLAY_ID} {
        position: fixed; inset: 0; z-index: 2147483646; overflow: auto;
        background: #f4f4f4; color: #111; font: 14px/1.4 system-ui, sans-serif;
      }
      #${OVERLAY_ID} .abf-bar {
        position: sticky; top: 0; background: #fff; padding: 10px 16px;
        display: flex; gap: 16px; align-items: center; flex-wrap: wrap;
        border-bottom: 1px solid #ddd; z-index: 1;
      }
      #${OVERLAY_ID} .abf-grid {
        display: grid; gap: 12px; padding: 16px;
        grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      }
      #${OVERLAY_ID} .abf-item {
        background: #fff; border-radius: 8px; padding: 8px; color: inherit;
        text-decoration: none; display: flex; flex-direction: column; gap: 4px;
        box-shadow: 0 1px 3px rgba(0,0,0,.12);
      }
      #${OVERLAY_ID} .abf-item img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 6px; }
      #${OVERLAY_ID} .abf-price { font-weight: 700; font-size: 16px; color: #e62e04; }
      #${OVERLAY_ID} .abf-ship { font-size: 12px; color: #555; }
      #${OVERLAY_ID} .abf-title { font-size: 12px; overflow: hidden; display: -webkit-box;
        -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
      #${OVERLAY_ID} .abf-tag { font-size: 11px; background: #fde8e3; color: #b32200;
        border-radius: 4px; padding: 0 5px; align-self: flex-start; }`;
    document.documentElement.appendChild(st);
  }

  // ---------- banner ----------
  function ensureBanner() {
    let b = document.getElementById(BANNER_ID);
    if (b) return b;
    b = document.createElement('div');
    b.id = BANNER_ID;
    const row1 = document.createElement('div');
    row1.className = 'abf-row';
    const msg = document.createElement('span');
    msg.dataset.r = 'msg';
    row1.appendChild(msg);
    const row2 = document.createElement('div');
    row2.className = 'abf-row';
    for (const r of ['filter', 'sort', 'reopen']) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.r = r;
      row2.appendChild(btn);
    }
    b.append(row1, row2);
    b.querySelector('[data-r=reopen]').textContent = t('reopenResults');
    b.querySelector('[data-r=filter]').addEventListener('click', () => { showAll = !showAll; process(); });
    b.querySelector('[data-r=sort]').addEventListener('click', startCollect);
    b.querySelector('[data-r=reopen]').addEventListener('click', () => lastItems && showOverlay(lastItems, 0));
    document.documentElement.appendChild(b);
    return b;
  }

  function updateBanner(bundles, total) {
    const b = ensureBanner();
    b.querySelector('[data-r=msg]').textContent = t('bannerCount', bundles, total);
    const f = b.querySelector('[data-r=filter]');
    f.style.display = enabled ? '' : 'none';
    f.textContent = showAll ? t('bundlesOnly') : t('showAll');
    const s = b.querySelector('[data-r=sort]');
    s.disabled = busy;
    s.textContent = busy ? progressText : t('sortButton', pages);
    b.querySelector('[data-r=reopen]').style.display = lastItems ? '' : 'none';
  }

  function cleanup() {
    document.querySelectorAll(`[${HIDE_ATTR}]`).forEach(e => e.removeAttribute(HIDE_ATTR));
    [BANNER_ID, OVERLAY_ID].forEach(id => { const e = document.getElementById(id); if (e) e.remove(); });
  }

  // ---------- multi-page collection + results overlay ----------
  async function startCollect() {
    if (busy) return;
    busy = true;
    progressText = t('loading');
    process();
    const startPage = parseInt(new URL(location.href).searchParams.get('page'), 10) || 1;
    try {
      const res = await api.runtime.sendMessage({ type: 'collect', url: location.href, startPage, pages });
      const seen = new Set();
      lastItems = (res.items || []).filter(it => {
        const k = it.id || it.href;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      busy = false;
      process();
      showOverlay(lastItems, res.errors || 0);
    } catch (e) {
      busy = false;
      process();
    }
  }

  function check(label, checked, onChange) {
    const l = document.createElement('label');
    const i = document.createElement('input');
    i.type = 'checkbox';
    i.checked = checked;
    i.addEventListener('change', onChange);
    l.append(i, ' ' + label);
    return { label: l, input: i };
  }

  function showOverlay(items, errors) {
    const old = document.getElementById(OVERLAY_ID);
    if (old) old.remove();
    const ov = document.createElement('div');
    ov.id = OVERLAY_ID;

    const bar = document.createElement('div');
    bar.className = 'abf-bar';
    const count = document.createElement('strong');
    const ship = check(t('includeShipping'), true, render);
    const onlyB = check(t('bundlesOnly'), enabled, render);
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = t('close');
    close.addEventListener('click', () => ov.remove());
    bar.append(count, ship.label, onlyB.label, close);

    const grid = document.createElement('div');
    grid.className = 'abf-grid';
    ov.append(bar, grid);

    function render() {
      const useShip = ship.input.checked;
      const eff = i => i.price == null ? Infinity
        : (useShip && i.shipping != null ? i.price + i.shipping : i.price);
      const list = items.filter(i => !onlyB.input.checked || i.bundle)
        .sort((a, b) => { const x = eff(a), y = eff(b); return x === y ? 0 : x < y ? -1 : 1; });
      count.textContent = t('resultCount', list.length) + (errors ? t('failedPages', errors) : '');
      grid.textContent = '';
      list.forEach(i => {
        const a = document.createElement('a');
        a.className = 'abf-item';
        a.href = i.href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        if (i.img) { const im = document.createElement('img'); im.src = i.img; im.loading = 'lazy'; a.append(im); }
        const p = document.createElement('div');
        p.className = 'abf-price';
        p.textContent = i.priceRaw || t('priceNA');
        const s = document.createElement('div');
        s.className = 'abf-ship';
        s.textContent = i.shipping === 0 ? t('freeShipping')
          : i.shipping != null ? t('shippingCost', i.shippingRaw, eff(i).toFixed(2))
          : t('shippingNA');
        const ti = document.createElement('div');
        ti.className = 'abf-title';
        ti.textContent = i.title;
        a.append(p, s, ti);
        if (i.bundle) { const g = document.createElement('span'); g.className = 'abf-tag'; g.textContent = t('bundleTag'); a.append(g); }
        grid.append(a);
      });
    }
    render();
    document.documentElement.appendChild(ov);
  }

  // ---------- main logic ----------
  function process() {
    if (!isSearchPage()) { cleanup(); return; }
    ensureStyle();
    const cards = findCards();
    if (!cards.size) return;
    let bundles = 0;
    cards.forEach(card => {
      const b = isBundle(card);
      if (b) bundles++;
      card.toggleAttribute(HIDE_ATTR, enabled && !showAll && !b);
    });
    updateBanner(bundles, cards.size);
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(process, 250);
  }

  async function init() {
    const who = await api.runtime.sendMessage({ type: 'whoami' }).catch(() => null);
    await loadSettings();
    if (who && who.scrape) { await scrapeMode(); return; }
    process();
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
    api.storage.onChanged.addListener(async () => { await loadSettings(); process(); });
    api.runtime.onMessage.addListener(msg => {
      if (msg && msg.type === 'progress') {
        progressText = t('pageProgress', msg.done + 1, msg.total);
        process();
      }
    });
  }

  init();
})();
