const { handleSearch } = require('../local-server');

module.exports = async function search(request, response) {
  const requestUrl = new URL(request.url, `https://${request.headers.host || 'vercel.app'}`);
  return handleSearch(requestUrl, response);
};
