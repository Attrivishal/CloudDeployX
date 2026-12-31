// HTTP server powering the CloudDeployX Web Playground, scan stats API, /health probe, and Prometheus /metrics.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { runScan, isRemoteTarget, compareReports } = require('./scanner/index');

const INDEX_HTML_PATH = path.join(__dirname, 'public', 'index.html');
const STATS_FILE_PATH = process.env.SCAN_STATS_FILE || path.join(__dirname, '..', 'data', 'scans.json');
const MAX_BODY_BYTES = 16 * 1024;
const MAX_RECENT_SCANS = 12;

function loadStats() {
  try {
    if (fs.existsSync(STATS_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STATS_FILE_PATH, 'utf8'));
      return {
        totalScans: Number(parsed.totalScans) || 0,
        recentScans: Array.isArray(parsed.recentScans) ? parsed.recentScans : []
      };
    }
  } catch {
    // Fallback to empty stats if file is unreadable
  }
  return { totalScans: 0, recentScans: [] };
}

function saveStats(stats) {
  try {
    fs.mkdirSync(path.dirname(STATS_FILE_PATH), { recursive: true });
    fs.writeFileSync(STATS_FILE_PATH, JSON.stringify(stats, null, 2), 'utf8');
  } catch {
    // Non-fatal if stats persistence fails in read-only environments
  }
}

function recordScan(report) {
  const stats = loadStats();
  stats.totalScans += 1;
  stats.recentScans.unshift({
    target: report.target,
    totalScore: report.totalScore,
    rating: report.rating,
    bestRole: report.bestFitRole ? report.bestFitRole.role : 'N/A',
    detectedStack: Array.isArray(report.detectedStack) ? report.detectedStack : [],
    scannedAt: new Date().toISOString()
  });
  stats.recentScans = stats.recentScans.slice(0, MAX_RECENT_SCANS);
  saveStats(stats);
  return stats;
}

function getPublicStats() {
  const stats = loadStats();
  const uniqueRepos = new Set(stats.recentScans.map((s) => s.target)).size;
  return {
    totalScans: stats.totalScans,
    uniqueRepos,
    recentScans: stats.recentScans
  };
}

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

  if (req.url === '/metrics' && req.method === 'GET') {
    const stats = getPublicStats();
    const lines = [
      '# HELP clouddeployx_scans_total Total repository scans performed',
      '# TYPE clouddeployx_scans_total counter',
      `clouddeployx_scans_total ${stats.totalScans}`,
      '# HELP clouddeployx_process_uptime_seconds Process uptime in seconds',
      '# TYPE clouddeployx_process_uptime_seconds gauge',
      `clouddeployx_process_uptime_seconds ${process.uptime().toFixed(2)}`
    ];
    res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4; charset=utf-8' });
    res.end(`${lines.join('\n')}\n`);
    return;
  }

  if (req.url === '/api/stats' && req.method === 'GET') {
    sendJson(res, 200, getPublicStats());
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
      recordScan(report);
      sendJson(res, 200, report);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (req.url === '/api/compare' && req.method === 'POST') {
    try {
      const { targetA, targetB } = await readJsonBody(req);
      if (
        typeof targetA !== 'string' ||
        typeof targetB !== 'string' ||
        !isRemoteTarget(targetA.trim()) ||
        !isRemoteTarget(targetB.trim())
      ) {
        sendJson(res, 400, { error: 'Provide two valid public GitHub URLs or owner/repo slugs' });
        return;
      }
      const comparison = compareReports(runScan(targetA.trim()), runScan(targetB.trim()));
      sendJson(res, 200, comparison);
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
