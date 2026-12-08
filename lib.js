// Pure helpers to read price and shipping from the text of a product card.
var ABF = (() => {
  const CUR = '(?:€|EUR|US\\s?\\$|R\\$|\\$|£|CHF|zł|PLN|kr)';
  const NUM = '\\d[\\d.,]*\\d|\\d';
  const MONEY_SRC = `(?:${CUR}\\s?(${NUM}))|(?:(${NUM})\\s?${CUR})`;
  // Amounts preceded by these words are not the price (coupons, discounts, shipping).
  // Multilingual: English, Italian, German, French.
  const SKIP_BEFORE = /\b(sconto|off|coupon|risparm\w*|save|sopra|oltre|over|above|spedizione|shipping|versand|livraison)\W{0,6}$/i;
  const FREE_SHIP = /(free\s+shipping|spedizione\s+gratuit\w*|livraison\s+gratuite|kostenloser\s+versand|env[ií]o\s+gratis)/i;
  const SHIP_KW = /(shipping|spedizione|livraison|versand|env[ií]o)/i;

  function parseAmount(s) {
    const dec = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','));
    if (dec === -1) return parseFloat(s);
    const intPart = s.slice(0, dec).replace(/[.,]/g, '');
    const frac = s.slice(dec + 1);
    if (frac.length === 3 && intPart !== '0') return parseFloat(intPart + frac); // thousands separator
    if (frac.length <= 2) return parseFloat(intPart + '.' + frac);
    return parseFloat(intPart + frac);
  }

  function allMoney(text) {
    const re = new RegExp(MONEY_SRC, 'g');
    const out = [];
    let m;
    while ((m = re.exec(text))) {
      out.push({ raw: m[0].trim(), value: parseAmount(m[1] || m[2]), index: m.index });
    }
    return out;
  }

  function findPrice(text) {
    for (const m of allMoney(text)) {
      const before = text.slice(Math.max(0, m.index - 16), m.index);
      if (!SKIP_BEFORE.test(before)) return m;
    }
    return null;
  }

  function findShipping(text) {
    if (FREE_SHIP.test(text)) return { value: 0, raw: 'free' };
    const k = text.search(SHIP_KW);
    if (k < 0) return null;
    const ms = allMoney(text.slice(k, k + 60));
    return ms.length ? ms[0] : null;
  }

  return { parseAmount, allMoney, findPrice, findShipping };
})();
if (typeof module !== 'undefined') module.exports = ABF;
