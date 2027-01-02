// A stand-in for Concept2's server, following their published API. For tests only.
const http = require('node:http');
exports.start = async () => {
  const fake = { results: [], tokens: 0, valid: '', refresh: '', fail: 0, scope: '', code: 'one-time-code' };
  const server = http.createServer(async (request, response) => {
    let body = ''; for await (const chunk of request) body += chunk;
    const url = new URL(request.url, 'http://localhost');
    const json = (status, data) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(data)); };
    if (url.pathname === '/oauth/authorize') {
      fake.scope = url.searchParams.get('scope');
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.search = new URLSearchParams({ code: fake.code, state: url.searchParams.get('state') });
      response.writeHead(302, { location: back.toString() }); return response.end();
    }
    if (url.pathname === '/oauth/access_token') {
      const form = new URLSearchParams(body), grant = form.get('grant_type');
      const ok = form.get('client_id') === 'test-id' && form.get('client_secret') === 'test-secret'
        && (grant === 'authorization_code' ? form.get('code') === fake.code : form.get('refresh_token') === fake.refresh);
      if (!ok) return json(400, { message: 'invalid' });
      fake.tokens++; fake.valid = `access-${fake.tokens}`; fake.refresh = `refresh-${fake.tokens}`;
      return json(200, { access_token: fake.valid, refresh_token: fake.refresh, expires_in: 604800, token_type: 'Bearer' });
    }
    if (url.pathname === '/api/users/me/results' && request.method === 'POST') {
      if (fake.fail) return json(fake.fail, { message: 'Validation', errors: { distance: ['Bad distance.'] } });
      if (request.headers.authorization !== `Bearer ${fake.valid}`) return json(401, {});
      const r = JSON.parse(body);
      if (!r.type || !r.date || !Number.isInteger(r.distance) || !Number.isInteger(r.time) || !/^[HL]$/.test(r.weight_class)) return json(422, { message: 'Missing field' });
      if (fake.results.some((x) => x.date === r.date && x.time === r.time && x.distance === r.distance)) return json(409, { message: 'Duplicate result' });
      fake.results.push(r); return json(201, { data: { id: fake.results.length } });
    }
    json(404, {});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  fake.url = `http://127.0.0.1:${server.address().port}`;
  fake.stop = () => { server.closeAllConnections(); server.close(); };
  return fake;
};
