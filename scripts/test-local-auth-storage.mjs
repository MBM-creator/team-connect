import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
const config = JSON.parse(await readFile(process.argv[2], 'utf8'));
const base = config.API_URL;
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname), 'Only isolated local Supabase is permitted');
const anon = config.ANON_KEY;
const service = config.SERVICE_ROLE_KEY;
assert.ok(anon && service, 'Local keys missing');
const password = 'Synthetic-Only-Password-2026!';
const call = async (path, key, token, body) => fetch(base + '/auth/v1/' + path, {
  method: body === undefined ? 'GET' : 'POST',
  headers: { apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
});
const sessions = [];
for (const name of ['alice', 'bob']) {
  const email = name + '-' + randomUUID() + '@example.invalid';
  const created = await call('admin/users', service, service, { email, password, email_confirm: true });
  assert.equal(created.status, 200, 'Local fixture user creation');
  const user = await created.json();
  const signed = await call('token?grant_type=password', anon, anon, { email, password });
  assert.equal(signed.status, 200, 'Local password sign-in');
  const session = await signed.json();
  assert.equal(session.user.id, user.id);
  const verified = await call('user', anon, session.access_token);
  assert.equal(verified.status, 200);
  assert.equal((await verified.json()).id, user.id);
  sessions.push(session);
}
assert.notEqual(sessions[0].user.id, sessions[1].user.id);
for (const token of ['', 'invalid', sessions[0].access_token.slice(0, -8) + 'tampered']) {
  const response = await call('user', anon, token);
  assert.ok(response.status === 401 || response.status === 403, 'Missing or forged token must be rejected');
}
// Prove expiry with an independently accepted signed control token.
const claims = JSON.parse(Buffer.from(sessions[0].access_token.split('.')[1], 'base64url'));
assert.ok(config.JWT_SECRET, 'Local JWT secret required for signed expiry test');
const sign = payload => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return header + '.' + body + '.' + createHmac('sha256', config.JWT_SECRET).update(header + '.' + body).digest('base64url');
};
const control = sign({ ...claims, exp: Math.floor(Date.now() / 1000) + 300 });
assert.equal((await call('user', anon, control)).status, 200, 'Signed expiry control must be accepted');
const expired = sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 3600 });
assert.ok([401, 403].includes((await call('user', anon, expired)).status), 'Actually expired signed token must be rejected');
const logout = await call('logout?scope=global', anon, sessions[0].access_token, {});
assert.ok(logout.status === 204 || logout.status === 200, 'Global local sign-out');
const refresh = await call('token?grant_type=refresh_token', anon, anon, { refresh_token: sessions[0].refresh_token });
assert.ok(refresh.status >= 400 && refresh.status < 500, 'Revoked refresh token cannot issue a new session');
const afterLogout = await call('user', anon, sessions[0].access_token);
console.log('Real isolated Auth integration passed: two identities, sign-in, provider verification, missing/forged/signed-expired credentials, global logout and revoked refresh-token rejection.');
assert.ok([401, 403].includes(afterLogout.status), 'Revoked local session access token must be rejected by provider verification');
console.log('Revoked local session access token rejected by provider verification.');
assert.equal((await call('user', anon, sessions[1].access_token)).status, 200, 'Revocation must not affect the other identity');

const storageCall = (path, token, method, body, headers = {}) => fetch(base + '/storage/v1/' + path, {
  method, headers: { apikey: service, Authorization: 'Bearer ' + token, ...headers },
  ...(body === undefined ? {} : { body }),
});
const bucketResponse = await storageCall('bucket', service, 'POST', JSON.stringify({ id: 'daily-reports', name: 'daily-reports', public: false }), { 'Content-Type': 'application/json' });
assert.ok([200, 201, 409].includes(bucketResponse.status), 'Local private bucket setup');
const ownPath = 'jobs/own-job__11111111/media/videos/' + randomUUID() + '.mp4';
const foreignPath = 'jobs/foreign-job__22222222/media/videos/' + randomUUID() + '.mp4';
const signed = await storageCall('object/upload/sign/daily-reports/' + ownPath, service, 'POST', '{}', { 'Content-Type': 'application/json' });
assert.equal(signed.status, 200, 'Create exact-path local upload grant');
const uploadToken = (await signed.json()).token;
assert.ok(uploadToken, 'Storage returned signed upload token');
const b64 = value => Buffer.from(value).toString('base64');
const createTus = (path, signature) => storageCall(signature ? 'upload/resumable/sign' : 'upload/resumable', sessions[1].access_token, 'POST', undefined, {
  'Tus-Resumable': '1.0.0', 'Upload-Length': '4',
  'Upload-Metadata': 'bucketName ' + b64('daily-reports') + ',objectName ' + b64(path) + ',contentType ' + b64('video/mp4'),
  ...(signature ? { 'x-signature': signature } : {}),
});
const unapproved = await createTus(foreignPath);
assert.ok(unapproved.status >= 400 && unapproved.status < 500, 'Authentication alone cannot create arbitrary video objects');
const crossPath = await createTus(foreignPath, uploadToken);
assert.ok(crossPath.status >= 400 && crossPath.status < 500, 'Signed grant cannot be replayed for a foreign object path');
const allowedTus = await createTus(ownPath, uploadToken);
assert.equal(allowedTus.status, 201, 'Exact-path signed TUS upload creation succeeds');
const location = allowedTus.headers.get('location');
assert.ok(location, 'TUS upload URL returned');
const uploadUrl = new URL(location, base);
assert.ok(uploadUrl.pathname.startsWith('/storage/v1/upload/resumable/'), 'Expected local TUS URL');
const patch = await fetch(base + uploadUrl.pathname + uploadUrl.search, {
  method: 'PATCH', headers: { apikey: anon, Authorization: 'Bearer ' + sessions[1].access_token,
    'x-signature': uploadToken, 'Tus-Resumable': '1.0.0', 'Upload-Offset': '0', 'Content-Type': 'application/offset+octet-stream' },
  body: new Uint8Array([0, 0, 0, 0]),
});
assert.equal(patch.status, 204, 'Signed TUS upload completes');
const overwrite = await createTus(ownPath, uploadToken);
let overwriteStatus = overwrite.status;
if (overwrite.status === 201) {
  const retryLocation = new URL(overwrite.headers.get('location'), base);
  const retryPatch = await fetch(base + retryLocation.pathname + retryLocation.search, {
    method: 'PATCH', headers: { apikey: anon, Authorization: 'Bearer ' + sessions[1].access_token,
      'x-signature': uploadToken, 'Tus-Resumable': '1.0.0', 'Upload-Offset': '0', 'Content-Type': 'application/offset+octet-stream' },
    body: new Uint8Array([1, 1, 1, 1]),
  });
  overwriteStatus = retryPatch.status;
}
assert.ok(overwriteStatus >= 400 && overwriteStatus < 500, 'Upload grant cannot overwrite an existing object');
const original = await storageCall('object/daily-reports/' + ownPath, service, 'GET');
assert.equal(original.status, 200);
assert.deepEqual(new Uint8Array(await original.arrayBuffer()), new Uint8Array([0, 0, 0, 0]), 'Denied overwrite preserves stored bytes');
console.log('Real Storage integration passed: unapproved authenticated upload denied, foreign-path signature replay denied, signed exact-path TUS creation/completion permitted, existing object overwrite denied.');
