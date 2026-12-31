const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const server = require('../src/app');

function request(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    server.listen(0, () => {
      const port = server.address().port;
      const payload = body ? JSON.stringify(body) : null;
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: urlPath,
          method,
          headers: payload
            ? {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload)
              }
            : {}
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => {
            data += chunk;
          });
          res.on('end', () => {
            server.close(() => resolve({ statusCode: res.statusCode, headers: res.headers, body: data }));
          });
        }
      );
      req.on('error', (err) => {
        server.close(() => reject(err));
      });
      if (payload) req.write(payload);
      req.end();
    });
  });
}

test('CloudDeployX server test suite', async (t) => {
  await t.test('GET / returns 200 and Web Playground HTML', async () => {
    const res = await request('GET', '/');
    assert.strictEqual(res.statusCode, 200);
    assert.match(res.headers['content-type'], /text\/html/);
    assert.match(res.body, /CloudDeployX/);
    assert.match(res.body, /Repo Readiness/);
  });

  await t.test('GET /health returns 200 and JSON status', async () => {
    const res = await request('GET', '/health');
    assert.strictEqual(res.statusCode, 200);
    assert.match(res.headers['content-type'], /application\/json/);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.status, 'ok');
    assert.strictEqual(typeof body.uptime, 'number');
  });

  await t.test('GET /metrics returns Prometheus metrics text', async () => {
    const res = await request('GET', '/metrics');
    assert.strictEqual(res.statusCode, 200);
    assert.match(res.headers['content-type'], /text\/plain/);
    assert.match(res.body, /clouddeployx_scans_total/);
    assert.match(res.body, /clouddeployx_process_uptime_seconds/);
  });

  await t.test('GET /api/stats returns scan activity summary', async () => {
    const res = await request('GET', '/api/stats');
    assert.strictEqual(res.statusCode, 200);
    assert.match(res.headers['content-type'], /application\/json/);
    const body = JSON.parse(res.body);
    assert.strictEqual(typeof body.totalScans, 'number');
    assert.ok(Array.isArray(body.recentScans));
  });

  await t.test('POST /api/scan rejects local paths and empty targets with 400', async () => {
    const res = await request('POST', '/api/scan', { target: '/etc/passwd' });
    assert.strictEqual(res.statusCode, 400);
    const body = JSON.parse(res.body);
    assert.match(body.error, /valid public GitHub/i);
  });

  await t.test('POST /api/compare rejects invalid targets with 400', async () => {
    const res = await request('POST', '/api/compare', { targetA: '/etc/passwd', targetB: 'Attrivishal/CloudDeployX' });
    assert.strictEqual(res.statusCode, 400);
    const body = JSON.parse(res.body);
    assert.match(body.error, /valid public GitHub/i);
  });
});
