import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { hashPassword, signJwt, verifyJwt, verifyPassword } from '../../server/src/auth/security.js';

describe('Auth security primitives', () => {
  it('hashes and verifies passwords with unique random salts', () => {
    const h1 = hashPassword('SecretPass99');
    const h2 = hashPassword('SecretPass99');
    assert.notEqual(h1, h2);
    assert.equal(verifyPassword('SecretPass99', h1), true);
    assert.equal(verifyPassword('WrongPass', h1), false);
    assert.equal(verifyPassword('SecretPass99', 'corrupted'), false);
  });

  it('signs, verifies, and rejects tampered or expired JWTs', () => {
    const secret = 'unit-test-secret-at-least-32-chars-long';
    const token = signJwt(
      { sub: 'u1', email: 'fan@example.com', name: 'Fan', role: 'fan' },
      secret,
      3600,
    );

    const payload = verifyJwt(token, secret);
    assert.ok(payload);
    assert.equal(payload.sub, 'u1');
    assert.equal(payload.role, 'fan');

    // Wrong secret rejected
    assert.equal(verifyJwt(token, 'different-secret-value'), null);

    // Tampered payload (privilege escalation attempt) rejected
    const [h, , s] = token.split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: 'u1', email: 'fan@example.com', name: 'Fan', role: 'admin', iat: 1, exp: 9999999999 }),
    ).toString('base64url');
    assert.equal(verifyJwt(`${h}.${forgedPayload}.${s}`, secret), null);

    // Expired token rejected
    const expired = signJwt(
      { sub: 'u1', email: 'fan@example.com', name: 'Fan', role: 'fan' },
      secret,
      -10,
    );
    assert.equal(verifyJwt(expired, secret), null);
  });
});
