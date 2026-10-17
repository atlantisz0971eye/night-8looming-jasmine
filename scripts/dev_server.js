#!/usr/bin/env node
// Local stand-in for Vercel: serves web/, data/ and runs api/*.js handlers.
// Usage: ANTS_ACCESS_CODE=test node scripts/dev_server.js [port]
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.argv[2]) || 8765;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
};

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    // cross-origin isolation lets the in-browser voice model use several threads
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
    if (url.pathname === '/') {
      res.writeHead(302, { location: '/web/' });
      return res.end();
    }
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5).replace(/[^a-z0-9_-]/gi, '');
      const file = path.join(ROOT, 'api', name + '.js');
      if (name.startsWith('_') || !fs.existsSync(file)) {
        res.writeHead(404);
        return res.end('not found');
      }
      delete require.cache[file];
      try {
        return await require(file)(req, res);
      } catch (e) {
        res.writeHead(500);
        return res.end('handler error: ' + e.message);
      }
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(ROOT, rel);
    const allowed = ['web', 'data'].some((d) => file.startsWith(path.join(ROOT, d) + path.sep));
    if (!allowed || !fs.existsSync(file) || path.basename(file).startsWith('._')) {
      res.writeHead(404);
      return res.end('not found');
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`ANTs dev server on http://127.0.0.1:${PORT}/`));
