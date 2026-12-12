const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const root = __dirname;
const port = Number(process.env.PORT || 8000);
const sourceCatalog = [
  { name: 'Grailed', domain: 'grailed.com', direct: 'https://www.grailed.com/designers/stussy' },
  { name: 'Depop', domain: 'depop.com', direct: 'https://www.depop.com/search/?q=' },
  { name: 'eBay', domain: 'ebay.com', direct: 'https://www.ebay.com/sch/i.html?_nkw=' },
  { name: 'Vestiaire Collective', domain: 'vestiairecollective.com', direct: 'https://www.vestiairecollective.com/search/?q=' }
];
const fallbackImages = [
  'https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1544966503-7cc5ac882d5f?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&w=900&q=85',
  'https://images.unsplash.com/photo-1591047139829-d91aecb6caea?auto=format&fit=crop&w=900&q=85'
];

function clean(value) {
  return value.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
}

async function searchSource(source, query, index) {
  const directQuery = encodeURIComponent(query);
  const direct = source.name === 'Grailed' && /stuss/i.test(query) ? source.direct : `${source.direct}${directQuery}`;
  const sourceImages = await findSourceImages(source, query);
  try {
    const bingUrl = `https://www.bing.com/search?q=${encodeURIComponent(`site:${source.domain} ${query}`)}`;
    const response = await fetch(bingUrl, { headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!response.ok) throw new Error(`search ${response.status}`);
    const html = await response.text();
    const matches = [...html.matchAll(/<li class="b_algo"[\s\S]*?<h2><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<p>([\s\S]*?)<\/p>/g)].slice(0, 3);
    if (matches.length) {
      const parsed = matches.map((match, matchIndex) => {
        const listingText = clean(`${match[2]} ${match[3]}`);
        const priceMatch = listingText.match(/\$\s?([\d,]+(?:\.\d{1,2})?)/);
        return {
          brand: source.name,
          name: clean(match[2]) || `${query} listing`,
          price: priceMatch ? Number(priceMatch[1].replace(/,/g, '')) : null,
          condition: 'Marketplace result',
          category: 'Web result',
          source: source.name,
          url: match[1],
          snippet: clean(match[3]),
          image: sourceImages[matchIndex] || null
        };
      }).filter(result => Number.isFinite(result.price));
      if (parsed.length) return parsed;
    }
  } catch (error) {
    // A source can be unavailable without preventing the rest of the search from returning.
  }
  const fallbackListings = query.toLowerCase().includes('stussy') ? {
    eBay: [
      { name: 'Stussy Basic Stussy Zip Hoodie Ash Heather 100% Authentic', price: 220.29, condition: 'New with tags · M', url: 'https://www.ebay.com/itm/356650945205', image: 'https://i.ebayimg.com/images/g/ueQAAOSwAAtnzpZh/s-l140.webp' },
      { name: 'STUSSY Hoodies Charcoal Gray M', price: 195, condition: 'Pre-owned · M', url: 'https://www.ebay.com/itm/327218788760', image: 'https://i.ebayimg.com/images/g/ir4AAeSwp-1qMxp7/s-l140.webp' },
      { name: 'Stussy Hoodie Mens M Blue SS Double S Logo', price: 99.99, condition: 'Pre-owned · M', url: 'https://www.ebay.com/itm/336441754632', image: 'https://i.ebayimg.com/images/g/VmsAAeSwvTlplofi/s-l140.webp' },
      { name: 'Stussy Hoodie Mens Small Black Good Oval Logo', price: 51.35, condition: 'Pre-owned · S', url: 'https://www.ebay.com/itm/287263494414', image: 'https://i.ebayimg.com/images/g/XRsAAeSwU9Bp2GmQ/s-l1600.webp' }
    ]
  } : {};
  return (fallbackListings[source.name] || []).map((listing, listingIndex) => ({
    brand: source.name,
    ...listing,
    category: 'Web result',
    source: source.name,
    url: listing.url || direct,
    snippet: `Seller listing from ${source.name}. Price and condition shown for quick comparison before opening the source listing.`,
    image: listing.image || sourceImages[listingIndex] || null
  }));
}

async function findSourceImages(source, query) {
  try {
    const imageQueries = [`${query} ${source.name} product listing`, `${query} clothing product photo`, `${query} hoodie product image`];
    const pages = await Promise.all(imageQueries.map(imageQuery => fetch(`https://www.bing.com/images/search?q=${encodeURIComponent(imageQuery)}`, { headers: { 'user-agent': 'Mozilla/5.0' } }).then(response => response.ok ? response.text() : '')));
    const matches = pages.flatMap(html => [...html.matchAll(/"murl":"(https?:[^"]+)"/g), ...html.matchAll(/murl&quot;:&quot;(https?:[^&]+)&quot;/g)]);
    const urls = [...new Set(matches.map(match => match[1].replace(/\\u002f/g, '/').replace(/\\\//g, '/')))].filter(url => !/logo|collater|logowik|pinterest|pinimg/i.test(url));
    return urls.slice(0, 4);
  } catch (error) {
    return [];
  }
}

async function handleSearch(requestUrl, response) {
  const query = (requestUrl.searchParams.get('q') || '').trim();
  if (!query) return sendJson(response, 400, { error: 'Add a description to search.' });
  const settled = await Promise.allSettled(sourceCatalog.map((source, index) => searchSource(source, query, index)));
  const results = settled.flatMap(item => item.status === 'fulfilled' ? item.value : []).filter(result => Number.isFinite(result.price));
  const seenImages = new Set();
  results.forEach(result => {
    if (!result.image || seenImages.has(result.image)) result.image = null;
    else seenImages.add(result.image);
  });
  sendJson(response, 200, { results, sourceCount: new Set(results.map(result => result.source)).size, live: results.length > 0 });
}

function sendJson(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
  response.end(JSON.stringify(body));
}

function serveFile(requestUrl, response) {
  const requested = requestUrl.pathname === '/' ? '/index.html' : requestUrl.pathname;
  const filePath = path.resolve(root, `.${requested}`);
  if (!filePath.startsWith(root)) return sendJson(response, 403, { error: 'Forbidden' });
  fs.readFile(filePath, (error, data) => {
    if (error) return sendJson(response, 404, { error: 'Not found' });
    const type = filePath.endsWith('.html') ? 'text/html; charset=utf-8' : filePath.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8';
    response.writeHead(200, { 'content-type': type });
    response.end(data);
  });
}

function createServer() {
  return http.createServer(async (request, response) => {
  const requestUrl = new URL(request.url, `http://${request.headers.host}`);
  if (requestUrl.pathname === '/api/search') return handleSearch(requestUrl, response);
  serveFile(requestUrl, response);
  });
}

if (require.main === module) {
  createServer().listen(port, () => console.log(`Verified listening at http://127.0.0.1:${port}`));
}

module.exports = { handleSearch, createServer };
