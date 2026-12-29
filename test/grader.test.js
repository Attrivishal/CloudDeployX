const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  findKey,
  deepGet,
  evaluateDirectory,
  runGrader
} = require('../src/grader');

test('Grader helpers and evaluation', async (t) => {
  await t.test('findKey normalizes case, spaces, hyphens, and underscores', () => {
    const obj = { 'Product ID': 101, 'runs-on': 'ubuntu-latest', first_name: 'Ada' };
    assert.strictEqual(findKey(obj, 'productid'), 101);
    assert.strictEqual(findKey(obj, 'runsOn'), 'ubuntu-latest');
    assert.strictEqual(findKey(obj, 'First Name'), 'Ada');
    assert.strictEqual(findKey(obj, 'missing'), undefined);
    assert.strictEqual(findKey(null, 'any'), undefined);
  });

  await t.test('deepGet traverses nested keys safely', () => {
    const obj = { Engine: { Details: { Horsepower: 300 } } };
    assert.strictEqual(deepGet(obj, ['engine', 'details', 'horsepower']), 300);
    assert.strictEqual(deepGet(obj, ['engine', 'missing', 'horsepower']), undefined);
  });

  await t.test('evaluateDirectory handles passed, failed, missing, and duplicate on: files', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clouddeployx-test-'));
    try {
      fs.writeFileSync(path.join(tmpDir, 'ok.yml'), 'on: push\njobs:\n  build:\n    runs-on: ubuntu-latest\n');
      fs.writeFileSync(path.join(tmpDir, 'bad.yml'), 'on: push\n');
      fs.writeFileSync(path.join(tmpDir, 'dup.yml'), 'on: push\non: pull_request\n');
      fs.writeFileSync(path.join(tmpDir, 'syntax.yml'), 'on: [unclosed\n');

      const tests = {
        'ok.yml': {
          name: 'Valid workflow',
          validate: (doc) => (doc && doc.jobs ? true : 'Missing jobs')
        },
        'bad.yml': {
          name: 'Invalid workflow',
          validate: (doc) => (doc && doc.jobs ? true : 'Missing jobs')
        },
        'dup.yml': {
          name: 'Duplicate on',
          validate: () => true
        },
        'syntax.yml': {
          name: 'Syntax error',
          validate: () => true
        },
        'missing.yml': {
          name: 'Missing file',
          validate: () => true
        }
      };

      const res = evaluateDirectory(tmpDir, tests, { checkDuplicateOn: true });
      assert.strictEqual(res.passed, 1);
      assert.strictEqual(res.total, 5);
      assert.strictEqual(res.results.find(r => r.filename === 'ok.yml').status, 'passed');
      assert.strictEqual(res.results.find(r => r.filename === 'bad.yml').status, 'failed');
      assert.strictEqual(res.results.find(r => r.filename === 'dup.yml').status, 'error');
      assert.strictEqual(res.results.find(r => r.filename === 'syntax.yml').status, 'error');
      assert.strictEqual(res.results.find(r => r.filename === 'missing.yml').status, 'not_started');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await t.test('runGrader returns 100% on repository exercises in json mode', () => {
    const origLog = console.log;
    console.log = () => {};
    try {
      const result = runGrader({ json: true });
      assert.strictEqual(result.overall.percent, 100);
      assert.strictEqual(result.overall.passed, result.overall.total);
    } finally {
      console.log = origLog;
    }
  });
});
