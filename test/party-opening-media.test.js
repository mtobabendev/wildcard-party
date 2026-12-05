import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8');
const size = p => statSync(new URL('public/assets/penny/card-art/' + p, root)).size;

test('Party opening videos use lighter versioned assets without removing the original artwork', () => {
  const app = read('src/App.jsx');
  const avatar = read('src/components/PennyActiveAvatar.jsx');
  assert.match(app, /PennyFBProfilePic1-avatar-v2\.webm/);
  assert.match(app, /PennyVsFacebook-silent-v2\.webm/);
  assert.match(avatar, /PennyFBProfilePic1-avatar-v2\.webm/);
  assert.ok(size('PennyFBProfilePic1-avatar-v2.webm') < size('PennyFBProfilePic1.webm') * .45);
  assert.ok(size('PennyVsFacebook-silent-v2.webm') < size('PennyVsFacebook.webm'));
  assert.match(app, /PennyFBProfilePic1-poster\.webp/);
  assert.match(app, /PennyVsFacebook-poster\.webp/);
});
