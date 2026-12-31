/**
 * Evaluates observability, health endpoints, metrics, and alerting signals.
 * Why: /health probes, Prometheus /metrics, and alerting rules let orchestrators and engineers detect failures early.
 */
function detectObservability(ctx) {
  const codeAndConfigFiles = ctx.files.filter(
    (f) =>
      /\.(js|ts|py|go|rs|java|yml|yaml|json)$/i.test(f) &&
      !f.startsWith('exercises/') &&
      !f.startsWith('test/') &&
      !f.startsWith('src/scanner/')
  );

  let hasHealthEndpoint = false;
  let hasMetrics = false;
  let hasAlertingOrStructuredLogs = false;

  for (const file of codeAndConfigFiles) {
    if (/prometheus|grafana|alert/i.test(file)) {
      hasMetrics = true;
    }

    const content = ctx.read(file);
    if (!content) continue;

    if (/['"`]\/(health|healthz|ready|readyz|livez)['"`]/i.test(content)) {
      hasHealthEndpoint = true;
    }
    if (/['"`]\/metrics['"`]|prom-client|prometheus_client|opentelemetry|scrape_configs/i.test(content)) {
      hasMetrics = true;
    }
    if (/alerting|alertmanager|\b(groups|rules)\s*:|pino|winston|structlog|zap\.New/i.test(content)) {
      hasAlertingOrStructuredLogs = true;
    }
  }

  const signals = [];
  const recommendations = [];
  let score = 0;

  if (hasHealthEndpoint) {
    score += 5;
    signals.push('Health/readiness endpoint detected');
  } else {
    recommendations.push({
      points: 5,
      pillar: 'Observability',
      message: 'Expose a /health or /ready endpoint for load-balancer and container probes'
    });
  }

  if (hasMetrics) {
    score += 6;
    signals.push('Metrics or monitoring configuration (Prometheus/Grafana/OTel)');
  } else {
    recommendations.push({
      points: 6,
      pillar: 'Observability',
      message: 'Expose /metrics or add Prometheus/OpenTelemetry instrumentation'
    });
  }

  if (hasAlertingOrStructuredLogs) {
    score += 4;
    signals.push('Alerting rules or structured logging configured');
  } else {
    recommendations.push({
      points: 4,
      pillar: 'Observability',
      message: 'Add structured logging or Prometheus alert rules'
    });
  }

  return {
    id: 'observability',
    label: 'Observability & Reliability',
    score,
    maxScore: 15,
    signals,
    recommendations
  };
}

module.exports = { detectObservability };
