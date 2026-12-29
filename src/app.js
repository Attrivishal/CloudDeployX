const fs = require('fs');
const http = require('http');
const path = require('path');
const { runScan, isRemoteTarget } = require('./scanner/index');

const INDEX_HTML_PATH = path.join(__dirname, 'public', 'index.html');
const MAX_BODY_BYTES = 16 * 1024;

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  if (req.url === '/health' && req.method === 'GET') {
    sendJson(res, 200, { status: 'ok', uptime: process.uptime() });
    return;
  }

  if (req.url === '/api/scan' && req.method === 'POST') {
    try {
      const { target } = await readJsonBody(req);
      if (typeof target !== 'string' || !target.trim() || !isRemoteTarget(target.trim())) {
        sendJson(res, 400, { error: 'Provide a valid public GitHub URL or owner/repo slug' });
        return;
      }
      const report = runScan(target.trim());
      sendJson(res, 200, report);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if ((req.url === '/' || req.url === '/index.html') && req.method === 'GET') {
    const html = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

if (require.main === module) {
  const port = process.env.PORT || 3000;
  server.listen(port, () => {
    console.log(`Server is running on port ${port}`);
  });
}

module.exports = server;
