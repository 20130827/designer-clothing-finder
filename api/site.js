const fs = require('node:fs');
const path = require('node:path');
const { handleSearch } = require('../local-server');

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8'
};

module.exports = function site(request, response) {
  const pathname = new URL(request.url, `https://${request.headers.host || 'vercel.app'}`).pathname;
  const requestUrl = new URL(request.url, `https://${request.headers.host || 'vercel.app'}`);
  if (pathname === '/api/search' || requestUrl.searchParams.has('q')) return handleSearch(requestUrl, response);
  const requested = pathname === '/' ? 'index.html' : pathname.slice(1);
  const fileName = ['index.html', 'styles.css', 'script.js'].includes(requested) ? requested : 'index.html';
  const filePath = path.join(process.cwd(), 'public', fileName);

  try {
    const data = fs.readFileSync(filePath);
    response.writeHead(200, { 'content-type': contentTypes[path.extname(fileName)] || 'text/plain; charset=utf-8' });
    response.end(data);
  } catch (error) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  }
};
