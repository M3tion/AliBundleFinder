const api = typeof browser !== 'undefined' ? browser : chrome;
const en = document.getElementById('enabled');
const kw = document.getElementById('kw');
const pg = document.getElementById('pages');

// Fill in translated texts
document.querySelectorAll('[data-i18n]').forEach(e => {
  e.textContent = api.i18n.getMessage(e.dataset.i18n);
});
document.querySelectorAll('[data-i18n-placeholder]').forEach(e => {
  e.placeholder = api.i18n.getMessage(e.dataset.i18nPlaceholder);
});

api.storage.local.get({ enabled: true, extraKeywords: '', pages: 5 }).then(s => {
  en.checked = s.enabled;
  kw.value = s.extraKeywords;
  pg.value = s.pages;
});
en.addEventListener('change', () => api.storage.local.set({ enabled: en.checked }));
kw.addEventListener('input', () => api.storage.local.set({ extraKeywords: kw.value }));
pg.addEventListener('change', () => {
  const v = Math.min(10, Math.max(1, parseInt(pg.value, 10) || 5));
  pg.value = v;
  api.storage.local.set({ pages: v });
});
