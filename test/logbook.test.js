import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import logbookModule from '../logbook.cjs';
import fakeModule from './fake-logbook.cjs';
const { Logbook, toResult, REDIRECT_URI } = logbookModule;

const flip = (b) => Buffer.from(b.map((x) => x ^ 90));
const crypt = { available: () => true, encrypt: (t) => flip(Buffer.from(t)).toString('base64'), decrypt: (t) => flip(Buffer.from(t, 'base64')).toString() };
const row = (over) => ({ endedAt: new Date(2027, 0, 2, 7, 5, 9).getTime(), elapsed: 482.64, distance: 2000, goalType: 'distance', finished: true, rate: 24.4, heartRate: 151.6, dragFactor: 118, ...over });

async function setup(t, signedIn = true) {
  const fake = await fakeModule.start(); t.after(fake.stop);
  const options = { baseUrl: fake.url, file: path.join(mkdtempSync(path.join(os.tmpdir(), 'longwater-logbook-')), 'logbook.json'), crypt, openExternal: (url) => { fetch(url).catch(() => {}); } };
  const book = new Logbook(options);
  book.configure({ clientId: ' test-id ', clientSecret: 'test-secret', weightClass: 'H' });
  if (signedIn) await book.signIn();
  return { fake, options, book };
}

test('converts a row to the units Concept2 documents', () => {
  const r = toResult(row(), 'L');
  assert.deepEqual({ ...r, timezone: 'x' }, { type: 'rower', date: '2027-01-02 07:05:09', timezone: 'x', distance: 2000, time: 4826, weight_class: 'L', workout_type: 'FixedDistanceSplits', comments: 'Rowed in Longwater', stroke_rate: 24, drag_factor: 118, heart_rate: { average: 152 } });
  assert.ok(r.timezone);
  assert.equal(toResult(row({ goalType: 'time' }), 'H').workout_type, 'FixedTimeSplits');
  assert.equal(toResult(row({ finished: false }), 'H').workout_type, 'JustRow');
  const bare = toResult(row({ goalType: null, heartRate: 0, dragFactor: 0, distance: 1234.9 }), 'H');
  assert.equal(bare.workout_type, 'JustRow'); assert.equal(bare.distance, 1234); assert.ok(!('heart_rate' in bare) && !('drag_factor' in bare));
  assert.equal(toResult(row({ elapsed: 126.055 }), 'H').time, 1260); // shown as 2:06.0
  assert.throws(() => toResult(row({ elapsed: NaN }), 'H'));
});

test('signs in, uploads, and survives a restart', async (t) => {
  const { fake, options, book } = await setup(t);
  assert.equal(fake.scope, 'results:write'); assert.equal(book.status().signedIn, true);
  assert.equal((await book.upload(row())).outcome, 'sent');
  const again = new Logbook(options);
  assert.equal(again.status().signedIn, true); assert.equal((await again.upload(row({ distance: 2500 }))).outcome, 'sent');
  assert.equal(fake.results.length, 2);
});

test('keeps secrets encrypted, private and out of the page', async (t) => {
  const { options, book } = await setup(t);
  for (const text of [readFileSync(options.file, 'utf8'), JSON.stringify(book.status())]) for (const secret of ['test-secret', 'test-id', 'access-1', 'refresh-1']) assert.ok(!text.includes(secret));
  assert.equal(statSync(options.file).mode & 0o777, 0o600);
  const locked = new Logbook({ ...options, file: options.file + '2', crypt: { ...crypt, available: () => false } });
  assert.throws(() => locked.configure({ clientId: 'a', clientSecret: 'b', weightClass: 'H' }), /keyring/);
});

test('renews an expired sign-in once', async (t) => {
  const { fake, book } = await setup(t);
  fake.valid = 'revoked';
  assert.equal((await book.upload(row())).outcome, 'sent'); assert.equal(fake.tokens, 2);
});

test('keeps failed rows and sends them later without duplicates', async (t) => {
  const { fake, options, book } = await setup(t);
  fake.fail = 503;
  assert.equal((await book.upload(row())).outcome, 'waiting');
  fake.fail = 422;
  assert.match((await book.upload(row({ distance: 3000 }))).error, /Bad distance/);
  fake.fail = 0;
  const later = new Logbook(options); assert.equal(later.status().waiting, 2);
  await Promise.all([later.flush(), later.flush()]);
  assert.equal(later.status().waiting, 0); assert.equal(fake.results.length, 2);
  assert.equal((await later.upload(row())).outcome, 'sent'); // the server answers 409
  assert.equal(fake.results.length, 2);
});

test('a rejected renewal signs out but keeps the row', async (t) => {
  const { fake, book } = await setup(t);
  fake.valid = fake.refresh = 'revoked';
  assert.equal((await book.upload(row())).outcome, 'waiting');
  assert.equal(book.status().signedIn, false); assert.equal(book.status().waiting, 1);
  await book.signIn();
  assert.equal(book.status().waiting, 0); assert.equal(fake.results.length, 1);
});

test('does nothing when signed out, and skips tiny rows', async (t) => {
  const { fake, book } = await setup(t, false);
  assert.equal((await book.upload(row())).outcome, 'off');
  await book.signIn(); assert.equal((await book.upload(row({ distance: 40 }))).outcome, 'short');
  book.signOut(); assert.equal(book.status().configured, true); assert.equal(book.status().signedIn, false);
  assert.equal(fake.results.length, 0);
});

test('ignores a forged sign-in reply, and can be cancelled', async (t) => {
  const { options } = await setup(t, false);
  let opened; const book = new Logbook({ ...options, openExternal: () => opened() });
  const ready = new Promise((r) => { opened = r; });
  const signing = assert.rejects(book.signIn(), /cancelled/);
  await ready;
  assert.equal((await fetch(`${REDIRECT_URI}?code=evil&state=wrong`)).status, 400);
  assert.equal(book.status().signedIn, false);
  book.cancelSignIn(); await signing;
});
