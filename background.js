const api = typeof browser !== 'undefined' ? browser : chrome;
const scrapeTabs = new Map(); // tabId -> { done, timer }
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Opens a results page in a background tab, waits for the content script to read
// it, then closes the tab.
function scrapePage(url) {
  return new Promise(async resolve => {
    const entry = {};
    let tab;
    try {
      tab = await api.tabs.create({ url, active: false });
    } catch (e) {
      resolve({ items: [], error: String(e) });
      return;
    }
    entry.done = res => {
      clearTimeout(entry.timer);
      scrapeTabs.delete(tab.id);
      api.tabs.remove(tab.id).catch(() => {});
      resolve(res);
    };
    entry.timer = setTimeout(() => entry.done({ items: [], error: 'timeout' }), 60000);
    scrapeTabs.set(tab.id, entry);
  });
}

async function collect(baseUrl, startPage, pages, mainTabId) {
  const all = [];
  let errors = 0;
  for (let i = 0; i < pages; i++) {
    api.tabs.sendMessage(mainTabId, { type: 'progress', done: i, total: pages }).catch(() => {});
    const u = new URL(baseUrl);
    u.searchParams.set('page', String(startPage + i));
    const res = await scrapePage(u.toString());
    if (res.error) errors++;
    if (!res.items.length) break; // empty page: no more results (or an error)
    all.push(...res.items);
    await sleep(1200); // pause between pages to avoid looking like a bot
  }
  return { items: all, errors };
}

api.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === 'whoami') {
    return Promise.resolve({ scrape: !!(sender.tab && scrapeTabs.has(sender.tab.id)) });
  }
  if (msg.type === 'scrapeResult') {
    const e = sender.tab && scrapeTabs.get(sender.tab.id);
    if (e) e.done({ items: msg.items || [] });
    return;
  }
  if (msg.type === 'collect') {
    return collect(msg.url, msg.startPage, msg.pages, sender.tab.id);
  }
});
