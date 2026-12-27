import app from '../server-api.cjs';

export default (req, res) => {
  const requestUrl = new URL(req.url || '/', 'http://localhost');
  const apiPath = requestUrl.searchParams.get('path') || '';
  requestUrl.searchParams.delete('path');
  req.url = `/${apiPath}${requestUrl.search}`;
  app(req, res);
};
