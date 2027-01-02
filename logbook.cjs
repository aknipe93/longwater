// Sends finished rows to the Concept2 Logbook. Runs in Electron's main process so the
// client secret and tokens never reach the page. API: https://log.concept2.com/developers/documentation/
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');

const PORT = 47823;
const REDIRECT_URI = `http://localhost:${PORT}/callback`;
const SCOPE = 'results:write';
const MIN_METRES = 100; // shorter pulls are not worth a logbook entry
const SERVERS = {
  test: 'https://log-dev.concept2.com',
  live: 'https://log.concept2.com', // needs Concept2's approval first
};

const pad = (n) => String(n).padStart(2, '0');
function localDate(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// row: { endedAt, elapsed, distance, goalType, finished, rate, heartRate, dragFactor }
function toResult(row, weightClass) {
  const number = (v) => Number.isFinite(v) && v > 0;
  if (![row?.endedAt, row?.elapsed, row?.distance].every(number)) throw new Error('This row has no valid time or distance.');
  const fixed = row.finished && { distance: 'FixedDistanceSplits', time: 'FixedTimeSplits' }[row.goalType];
  return {
    type: 'rower',
    date: localDate(row.endedAt), // Concept2 wants the end of the workout
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    distance: Math.floor(row.distance + 1e-6),
    time: Math.floor(row.elapsed * 10 + 1e-6), // tenths of a second, cut off as on the summary screen
    weight_class: weightClass,
    workout_type: fixed || 'JustRow',
    comments: 'Rowed in Longwater',
    ...(number(row.rate) && { stroke_rate: Math.round(row.rate) }),
    ...(number(row.dragFactor) && { drag_factor: Math.round(row.dragFactor) }),
    ...(number(row.heartRate) && { heart_rate: { average: Math.round(row.heartRate) } }),
  };
}

class Logbook {
  #options; #state; #queue = Promise.resolve(); #cancelSignIn = null; #lastError = '';

  // crypt: { available(), encrypt(text) -> base64, decrypt(base64) -> text }
  constructor({ server = 'test', baseUrl = SERVERS[server], file, crypt, openExternal }) {
    this.#options = { server, baseUrl, file, crypt, openExternal };
    this.#state = { weightClass: '', pending: [], secrets: {} };
    if (!fs.existsSync(file)) return;
    try {
      const { secrets, ...rest } = JSON.parse(fs.readFileSync(file, 'utf8'));
      Object.assign(this.#state, rest);
      if (secrets) this.#state.secrets = JSON.parse(crypt.decrypt(secrets));
    } catch {
      // Usually a changed keyring. Waiting rows are kept; signing in again restores the rest.
      this.#lastError = 'Saved sign-in could not be read. Set up the Logbook again.';
    }
  }

  #save() {
    const { secrets, ...rest } = this.#state, { file, crypt } = this.#options;
    const body = { ...rest, secrets: Object.keys(secrets).length ? crypt.encrypt(JSON.stringify(secrets)) : null };
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(body), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
  }

  // Everything the page may know: no secrets or tokens.
  status() {
    const { secrets, weightClass, pending } = this.#state;
    return {
      server: this.#options.server, redirectUri: REDIRECT_URI, weightClass,
      configured: !!(secrets.clientId && secrets.clientSecret), signedIn: !!secrets.refreshToken,
      waiting: pending.length, error: this.#lastError,
    };
  }

  // A blank id or secret keeps the saved one.
  configure({ clientId, clientSecret, weightClass }) {
    if (!this.#options.crypt.available()) throw new Error('No system keyring is available to protect your key, so nothing was saved.');
    if (!['H', 'L'].includes(weightClass)) throw new Error('Choose a weight class.');
    const { secrets } = this.#state, id = clientId?.trim() || secrets.clientId, secret = clientSecret?.trim() || secrets.clientSecret;
    if (!id || !secret) throw new Error('Enter the client ID and client secret.');
    const changed = id !== secrets.clientId || secret !== secrets.clientSecret;
    this.#state.secrets = changed ? { clientId: id, clientSecret: secret } : secrets;
    this.#state.weightClass = weightClass;
    this.#lastError = '';
    this.#save();
  }

  // Concept2's own page handles the password, in the user's browser; we only receive a one-time code.
  async signIn() {
    const { secrets } = this.#state, { baseUrl, openExternal } = this.#options;
    if (!secrets.clientId) throw new Error('Set up the Logbook first.');
    this.#cancelSignIn?.();
    const state = randomBytes(24).toString('hex');
    const url = new URL('/oauth/authorize', baseUrl);
    url.search = new URLSearchParams({ client_id: secrets.clientId, scope: SCOPE, response_type: 'code', redirect_uri: REDIRECT_URI, state });
    const code = await this.#receiveCode(state, () => openExternal(url.toString()));
    await this.#fetchToken({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI });
    this.#lastError = '';
    await this.flush();
  }

  #receiveCode(state, ready) {
    return new Promise((resolve, reject) => {
      const server = http.createServer((request, response) => {
        const url = new URL(request.url, REDIRECT_URI);
        const reply = (status, text) => { response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' }); response.end(text); };
        if (url.pathname !== '/callback') return reply(404, 'Not found');
        // Ignore anything that is not the answer to the request we made.
        if (url.searchParams.get('state') !== state) return reply(400, 'This sign-in link does not match. Start again from Longwater.');
        const code = url.searchParams.get('code');
        reply(200, code ? 'Signed in. You can close this tab and return to Longwater.' : 'Sign-in was not completed. You can close this tab.');
        settle(code ? null : new Error('Sign-in was not completed.'), code);
      });
      const timer = setTimeout(() => settle(new Error('Sign-in timed out. Try again.')), 5 * 60_000);
      const settle = (error, code) => {
        clearTimeout(timer); server.close(); this.#cancelSignIn = null;
        if (error) reject(error); else resolve(code);
      };
      this.#cancelSignIn = () => settle(new Error('Sign-in was cancelled.'));
      server.on('error', (error) => settle(new Error(error.code === 'EADDRINUSE' ? `Port ${PORT} is in use by another program, so sign-in cannot finish.` : error.message)));
      server.listen(PORT, 'localhost', () => Promise.resolve().then(ready).catch(settle));
    });
  }

  cancelSignIn() { this.#cancelSignIn?.(); }

  signOut() {
    const { clientId, clientSecret } = this.#state.secrets;
    this.#state.secrets = clientId ? { clientId, clientSecret } : {};
    this.#save();
  }

  async #request(path, options) {
    return fetch(new URL(path, this.#options.baseUrl), { ...options, redirect: 'error', signal: AbortSignal.timeout(20_000) })
      .catch(() => { throw new Error('Could not reach the Concept2 Logbook.'); });
  }

  async #fetchToken(grant) {
    const { clientId, clientSecret } = this.#state.secrets;
    const response = await this.#request('/oauth/access_token', {
      method: 'POST', body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, scope: SCOPE, ...grant }),
    });
    if (!response.ok) {
      const rejected = response.status < 500 && response.status !== 429;
      if (rejected && grant.grant_type === 'refresh_token') this.signOut();
      throw new Error(rejected ? 'Concept2 did not accept the sign-in. Check the client ID and secret, then sign in again.' : `The Logbook is having trouble (${response.status}).`);
    }
    const token = await response.json();
    if (!token.access_token) throw new Error('Concept2 sent an unexpected sign-in reply.');
    Object.assign(this.#state.secrets, {
      accessToken: token.access_token, refreshToken: token.refresh_token ?? this.#state.secrets.refreshToken,
      expiresAt: Date.now() + (token.expires_in ?? 3600) * 1000,
    });
    this.#save();
  }

  async #send(result) {
    const refresh = () => this.#fetchToken({ grant_type: 'refresh_token', refresh_token: this.#state.secrets.refreshToken });
    const post = () => this.#request('/api/users/me/results', {
      method: 'POST', body: JSON.stringify(result),
      headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${this.#state.secrets.accessToken}` },
    });
    if (Date.now() > this.#state.secrets.expiresAt - 60_000) await refresh();
    let response = await post();
    if (response.status === 401) { await refresh(); response = await post(); }
    if (response.ok || response.status === 409) return; // 409: it is already in the logbook
    const body = await response.json().catch(() => ({}));
    const detail = Object.values(body.errors ?? {}).flat().join(' ') || body.message || '';
    throw new Error(`The Logbook did not accept the row (${response.status}). ${String(detail).slice(0, 200)}`.trim());
  }

  // Saves the row to disk before sending, so a failed upload is never lost.
  async upload(row) {
    const { secrets, weightClass } = this.#state;
    if (!secrets.refreshToken) return { outcome: 'off' };
    if (row.distance < MIN_METRES) return { outcome: 'short' };
    const result = toResult(row, weightClass);
    this.#state.pending.push(result); this.#save();
    await this.flush();
    return { outcome: this.#state.pending.includes(result) ? 'waiting' : 'sent', error: this.#lastError };
  }

  // One at a time, so two calls can never send the same row or use the same refresh token.
  flush() {
    this.#queue = this.#queue.then(async () => {
      if (!this.#state.pending.length) return;
      this.#lastError = '';
      for (const result of [...this.#state.pending]) {
        if (!this.#state.secrets.refreshToken) { this.#lastError ||= 'Sign in to send waiting rows.'; return; }
        try {
          await this.#send(result);
          this.#state.pending = this.#state.pending.filter((r) => r !== result); this.#save();
        } catch (error) { this.#lastError = error.message; }
      }
    });
    return this.#queue;
  }
}

module.exports = { Logbook, toResult, SERVERS, REDIRECT_URI, PORT };
