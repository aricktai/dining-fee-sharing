'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const path = require('node:path');
const { once } = require('node:events');

const mockConfig = {
  SUPABASE_URL: 'https://dining.test.invalid',
  SUPABASE_PUBLISHABLE_KEY: 'sb_synthetic_playwright',
  HISTORY_LOGIN_EMAIL: 'dining@example.invalid',
};

async function startServer() {
  let html = readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
  for (const [key, value] of Object.entries(mockConfig)) {
    const assignment = new RegExp('const ' + key + '="[^"]*";', 'g');
    assert.equal([...html.matchAll(assignment)].length, 1, 'Expected one test configuration literal: ' + key);
    html = html.replace(assignment, 'const ' + key + '=' + JSON.stringify(value) + ';');
  }

  const server = createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/') {
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-DNS-Prefetch-Control': 'off',
      });
      response.end(html);
    } else {
      // Also refuse absolute URLs if the browser ever tries to use this server as a forward proxy.
      response.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}

module.exports = { startServer, mockConfig };
