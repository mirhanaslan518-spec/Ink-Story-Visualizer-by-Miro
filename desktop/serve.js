// Maps a request like  app://ink/assets/index.js  to a file inside the web folder, and nothing outside it.
const path = require('path');

function resolveRequest(webRoot, requestUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(requestUrl).pathname);
  } catch {
    return null;
  }
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  const root = path.resolve(webRoot);
  const file = path.resolve(root, '.' + pathname);
  if (file !== root && !file.startsWith(root + path.sep)) return null; // tried to climb out of the folder
  return file;
}

module.exports = { resolveRequest };
