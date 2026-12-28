import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { keysMatch } from '#src/lib/key.ts';
import { hashPassword, verifyPassword } from '#src/lib/password.ts';
import { slugify } from '#src/lib/slug.ts';
import { joinTags, splitTags } from '#src/lib/tags.ts';

describe('password', () => {
  it('hashes and verifies a password with random salt', () => {
    const h1 = hashPassword('MySecret123');
    const h2 = hashPassword('MySecret123');
    assert.notEqual(h1, h2);
    assert.equal(verifyPassword('MySecret123', h1), true);
    assert.equal(verifyPassword('WrongPass', h1), false);
  });
});

describe('keysMatch', () => {
  it('accepts an identical key', () => {
    assert.equal(keysMatch('anton-dev-key', 'anton-dev-key'), true);
  });

  it('rejects a different key of another length', () => {
    assert.equal(keysMatch('no', 'anton-dev-key'), false);
  });
});

describe('slugify', () => {
  it('keeps chinese and drops punctuation', () => {
    assert.equal(slugify('你好，世界'), '你好-世界');
  });

  it('folds an english title into a slug', () => {
    assert.equal(slugify('Hello, Site!'), 'hello-site');
  });
});

describe('tags', () => {
  it('splits what it joined', () => {
    assert.deepEqual(splitTags(joinTags(['React', 'Node.js'])), [
      'React',
      'Node.js',
    ]);
  });
});
