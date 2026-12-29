const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const server = require('../src/app');

function requestPath(urlPath) {
  return new Promise((resolve, reject) => {
    server.listen(0, () => {
      const port = server.address().port;
      http.get(`http://127.0.0.1:${port}${urlPath}`, (res) => {
        let data = '';
        res.on('data', chunk => {
          data += chunk;
        });
        res.on('end', () => {
          server.close(() => resolve({ statusCode: res.statusCode, headers: res.headers, body: data }));
        });
      }).on('error', (err) => {
        server.close(() => reject(err));
      });
    });
  });
}

test('CloudDeployX server test suite', async (t) => {
  await t.test('GET / returns 200 and success message', async () => {
    const res = await requestPath('/');
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.body, "CloudDeployX CI/CD is working....");
  });

  await t.test('GET /health returns 200 and JSON status', async () => {
    const res = await requestPath('/health');
    assert.strictEqual(res.statusCode, 200);
    assert.match(res.headers['content-type'], /application\/json/);
    const body = JSON.parse(res.body);
    assert.strictEqual(body.status, 'ok');
    assert.strictEqual(typeof body.uptime, 'number');
  });
});
