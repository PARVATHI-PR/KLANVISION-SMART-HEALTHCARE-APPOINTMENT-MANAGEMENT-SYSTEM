const apiHandler = require('../server.js');

module.exports = function vercelApiHandler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const route = url.searchParams.get('path');
  if (route !== null) {
    url.searchParams.delete('path');
    req.url = `/api/${route}${url.search}`;
  }
  return apiHandler(req, res);
};
