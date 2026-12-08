import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  decodeFlowState,
  encodeFlowState,
  isEmailAllowed,
  isVerifiedFlag,
  parseAllowedEmails,
  pkceChallenge,
  randomToken,
  safeNextPath,
  statesMatch,
  stripInstagramCode,
} from './oauth';

describe('safeNextPath', () => {
  it('keeps same-site paths', () => {
    assert.equal(safeNextPath('/settings'), '/settings');
    assert.equal(safeNextPath('/posts/123?tab=a#b'), '/posts/123?tab=a#b');
    assert.equal(safeNextPath('/'), '/');
  });

  it('rejects protocol-relative and absolute URLs', () => {
    for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', 'evil', '']) {
      assert.equal(safeNextPath(bad), '/', bad);
    }
    assert.equal(safeNextPath(null), '/');
    assert.equal(safeNextPath(undefined), '/');
  });
});

describe('allow-list', () => {
  it('parses comma-separated, trimmed, case-insensitive', () => {
    const allowed = parseAllowedEmails(' Owner@Example.com, second@example.com ,, ');
    assert.deepEqual([...allowed], ['owner@example.com', 'second@example.com']);
    assert.ok(isEmailAllowed('OWNER@example.COM', allowed));
    assert.ok(isEmailAllowed(' second@example.com ', allowed));
    assert.ok(!isEmailAllowed('stranger@example.com', allowed));
  });

  it('fails closed when empty or the email is missing', () => {
    assert.equal(parseAllowedEmails('').size, 0);
    assert.equal(parseAllowedEmails(undefined).size, 0);
    assert.ok(!isEmailAllowed('owner@example.com', parseAllowedEmails('')));
    assert.ok(!isEmailAllowed('', parseAllowedEmails('owner@example.com')));
    assert.ok(!isEmailAllowed(null, parseAllowedEmails('owner@example.com')));
  });

  it('treats only a true email_verified as verified', () => {
    assert.ok(isVerifiedFlag(true));
    assert.ok(isVerifiedFlag('true'));
    assert.ok(!isVerifiedFlag(false));
    assert.ok(!isVerifiedFlag('false'));
    assert.ok(!isVerifiedFlag(undefined));
  });
});

describe('state', () => {
  it('generates distinct URL-safe tokens', () => {
    const a = randomToken();
    const b = randomToken();
    assert.notEqual(a, b);
    assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  });

  it('matches only identical, non-empty states', () => {
    assert.ok(statesMatch('abc', 'abc'));
    assert.ok(!statesMatch('abc', 'abd'));
    assert.ok(!statesMatch('abc', 'abcd'));
    assert.ok(!statesMatch('', ''));
    assert.ok(!statesMatch(undefined, 'abc'));
    assert.ok(!statesMatch('abc', null));
  });

  it('round-trips the flow cookie and rejects garbage', () => {
    const value = { state: 's1', verifier: 'v1', next: '/settings' };
    assert.deepEqual(decodeFlowState(encodeFlowState(value)), value);
    assert.deepEqual(decodeFlowState(encodeFlowState({ state: 's2' })), { state: 's2' });
    assert.equal(decodeFlowState(undefined), null);
    assert.equal(decodeFlowState('not-base64-json'), null);
    assert.equal(decodeFlowState(Buffer.from('{"verifier":"x"}').toString('base64url')), null);
    assert.equal(decodeFlowState(Buffer.from('"str"').toString('base64url')), null);
  });

  it('derives the S256 PKCE challenge', () => {
    // RFC 7636 appendix B test vector.
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    assert.equal(pkceChallenge(verifier), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    assert.equal(
      pkceChallenge('x'),
      createHash('sha256').update('x').digest('base64url'),
    );
  });
});

describe('stripInstagramCode', () => {
  it('removes a trailing #_ only', () => {
    assert.equal(stripInstagramCode('AQBx#_'), 'AQBx');
    assert.equal(stripInstagramCode('AQBx'), 'AQBx');
    assert.equal(stripInstagramCode('AQ#_Bx'), 'AQ#_Bx');
  });
});
