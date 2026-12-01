const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { resolveRequest } = require('./serve');

const root = path.resolve('/app/web');

test('the front page and normal files resolve inside the web folder', () => {
  assert.equal(resolveRequest(root, 'app://ink/'), path.join(root, 'index.html'));
  assert.equal(resolveRequest(root, 'app://ink/index.html'), path.join(root, 'index.html'));
  assert.equal(resolveRequest(root, 'app://ink/assets/index-abc.js'), path.join(root, 'assets', 'index-abc.js'));
  assert.equal(resolveRequest(root, 'app://ink/assets/my%20file.js'), path.join(root, 'assets', 'my file.js'));
});

test('no request can ever resolve to a file outside the web folder', () => {
  const attempts = [
    'app://ink/../secret.txt',
    'app://ink/%2e%2e/%2e%2e/etc/passwd',
    'app://ink/..%2f..%2fetc/passwd',
    'app://ink/..%5c..%5cWindows/win.ini',
    'app://ink/assets/../../../etc/passwd',
    'app://ink/%E0%A4%A',
    'app://ink//etc/passwd',
    'app://ink/C:/Windows/win.ini',
  ];
  for (const url of attempts) {
    const file = resolveRequest(root, url);
    assert.ok(file === null || file === root || file.startsWith(root + path.sep), `${url} escaped to ${file}`);
  }
  assert.equal(resolveRequest(root, 'app://ink/..%2f..%2fetc/passwd'), null); // encoded slashes are refused outright
  assert.equal(resolveRequest(root, 'app://ink/%E0%A4%A'), null); // broken encoding is refused
});
