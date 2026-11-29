import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('./worker.js', import.meta.url), 'utf8');
const begin = source.indexOf('async function verifyEditorAccess(request, env) {');
const end = source.indexOf('\n// Respuestas privadas', begin);
assert.ok(begin >= 0 && end > begin, 'Se encuentra el verificador de Access');

const optionsSeen = [];
const sandbox = {
  accessKeySets: new Map(),
  URL,
  createRemoteJWKSet: (url) => ({ url: String(url) }),
  jwtVerify: async (token, keys, options) => {
    optionsSeen.push({ token, keys, options });
    if (token === 'invalid-token' || options.audience !== 'editor-aud' || options.issuer !== 'https://example.cloudflareaccess.com') {
      throw Error('JWT inválido');
    }
    return { payload: { email: token === 'no-email-token' ? '' : token === 'owner-token' ? 'owner@example.com' : 'coowner@example.com' } };
  }
};
runInNewContext(source.slice(begin, end) + '\nthis.verifyEditorAccess = verifyEditorAccess;', sandbox);
const env = { ACCESS_TEAM_DOMAIN: 'example.cloudflareaccess.com', ACCESS_AUD: 'editor-aud', EDITOR_EMAIL: 'owner@example.com' };
const request = (token) => ({ headers: { get: () => token } });
assert.equal((await sandbox.verifyEditorAccess(request('owner-token'), env)).email, 'owner@example.com');
assert.equal((await sandbox.verifyEditorAccess(request('coowner-token'), env)).email, 'coowner@example.com', 'El coowner autorizado por Access puede entrar');
assert.equal(await sandbox.verifyEditorAccess(request('invalid-token'), env), null, 'Nunca aceptar un JWT inválido');
assert.equal(await sandbox.verifyEditorAccess(request('no-email-token'), env), null, 'Requiere identidad con email');
assert.equal(await sandbox.verifyEditorAccess(request(null), env), null, 'Nunca aceptar peticiones sin JWT');
assert.equal(await sandbox.verifyEditorAccess(request('owner-token'), {...env, ACCESS_AUD: 'wrong-aud'}), null, 'El AUD de la aplicación es obligatorio');
assert.ok(optionsSeen.length >= 4);
for (const { options } of optionsSeen.slice(0, 4)) {
  assert.equal(options.issuer, 'https://example.cloudflareaccess.com');
  assert.equal(options.audience, 'editor-aud');
}
console.log('Cloudflare Access: múltiples identidades con JWT firmado, issuer y audience validados.');
