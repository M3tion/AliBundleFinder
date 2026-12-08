# AliBundleFinder

**AliBundleFinder** is a Firefox extension that improves AliExpress searches in two ways:

1. **Shows only Bundle Deals.** Many extensions hide bundle deals; this one does the opposite: in search results, only products with bundle offers stay visible.
2. **Sorts by price across several pages.** AliExpress's own "sort by price" is often unreliable. This extension loads several pages of results (5 by default, up to 10), reads the prices and shows everything in a single list from cheapest to most expensive, optionally including shipping costs.

The interface is available in **English** and **Italian** (it follows your Firefox language; English is the default).

> **Project status:** experimental. AliExpress changes its page structure often, so bundle detection and price parsing may stop working without notice. Bug reports and pull requests are welcome.

> **Disclaimer:** AliBundleFinder is an independent project. It is not affiliated with, endorsed by or sponsored by AliExpress or Alibaba Group.

## Installation (temporary)

1. Download or clone this repository.
2. In Firefox, open `about:debugging#/runtime/this-firefox`.
3. Click **Load Temporary Add-on...** and select the `manifest.json` file.

A temporary installation is removed when Firefox closes. For a permanent installation, the extension has to be signed on [addons.mozilla.org](https://addons.mozilla.org/developers/) (it can be "unlisted"), or you can use Firefox Developer Edition / Nightly.

## Usage

Run a search on AliExpress. A small panel appears in the bottom-right corner with:

- the number of bundles found (e.g. "Bundle Deals: 7 of 60 results");
- **Show all / Bundles only**: toggles the bundle filter on the page;
- **Sort N pages by price**: opens the next result pages in background tabs, reads them, closes them and shows a list sorted by price, with "Include shipping" and "Bundles only" options;
- **Results**: reopens the last list without reloading the pages.

From the extension popup you can turn the bundle filter off, change the number of pages to load (1–10) and add extra keywords to recognize bundles in your language.

## How it works

- **Card detection:** product cards are found from the page structure (links to `/item/` grouped in a grid), not from CSS class names, which AliExpress changes frequently.
- **Bundle detection:** a card is a bundle if one of its links points to a "BundleDeals" page, or if it contains phrases such as "Bundle deals" or "Offerte combinate".
- **Prices:** read from the card text (the first amount that does not look like a coupon or a shipping cost). It can be wrong on some cards, for example with price ranges.
- **Multiple pages:** the extension changes the `page` parameter in the URL and opens one page at a time, with a short pause between pages to avoid overloading the site.

## Known limitations

- Firefox throttles background tabs, so some lazy-loaded products may not show up.
- Loading many pages in a row may trigger an anti-bot check on AliExpress.
- The French, Spanish and Italian bundle keywords are unverified guesses.

## Project structure

| File | Purpose |
|---|---|
| `manifest.json` | Extension configuration (Manifest V2) |
| `content.js` | Bundle filter, panel, card parsing and results overlay |
| `lib.js` | Helpers to read price and shipping from text |
| `background.js` | Opens and closes the tabs used to load more pages |
| `popup.html`, `popup.js` | Settings |
| `_locales/` | Translations (`en`, `it`) |
| `icon.svg` | Icon |

To add another language, copy `_locales/en/messages.json` to `_locales/<language code>/messages.json` and translate the `message` fields.

## Privacy

The extension does not collect or send any data. It only runs on aliexpress.com and aliexpress.us pages and stores its settings locally in the browser.

## Disclaimer

Independent project, not affiliated with or endorsed by AliExpress or Alibaba.

## License

[MIT](LICENSE)
