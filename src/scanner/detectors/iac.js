/**
 * Evaluates Infrastructure as Code (IaC) and container orchestration definitions.
 * Why: Declarative IaC (Terraform/K8s/Compose) with environment separation makes cloud deployments repeatable and auditable.
 */
function detectIac(ctx) {
  const terraformFiles = ctx.files.filter((f) => /\.tf$/i.test(f));
  const pulumiFiles = ctx.files.filter((f) => /(^|\/)Pulumi\.ya?ml$/i.test(f));
  const ansibleFiles = ctx.files.filter((f) => /(^|\/)(ansible\.cfg|playbook.*\.ya?ml)$/i.test(f));
  const composeFiles = ctx.files.filter((f) => /(^|\/)(docker-)?compose(\.[^/]+)?\.ya?ml$/i.test(f));
  const helmFiles = ctx.files.filter((f) => /(^|\/)Chart\.ya?ml$/i.test(f));
  const kustomizeFiles = ctx.files.filter((f) => /(^|\/)kustomization\.ya?ml$/i.test(f));

  const k8sManifests = ctx.files.filter((f) => {
    if (!/\.(yml|yaml)$/i.test(f) || f.startsWith('.github/') || f.startsWith('exercises/')) {
      return false;
    }
    const content = ctx.read(f);
    return Boolean(content && /apiVersion\s*:/i.test(content) && /kind\s*:\s*(Deployment|Service|Ingress|StatefulSet|DaemonSet)/i.test(content));
  });

  const signals = [];
  const recommendations = [];
  let score = 0;

  const hasIac = terraformFiles.length > 0 || pulumiFiles.length > 0 || ansibleFiles.length > 0;
  if (hasIac) {
    score += 10;
    if (terraformFiles.length > 0) {
      signals.push(`Terraform IaC (${terraformFiles.length} .tf file${terraformFiles.length > 1 ? 's' : ''})`);
      const tfContent = terraformFiles.map((f) => ctx.read(f) || '').join('\n');
      if (!/required_version/i.test(tfContent)) {
        recommendations.push({
          points: 1,
          pillar: 'IaC',
          message: 'Pin Terraform required_version in versions.tf for reproducible applies'
        });
      }
    }
    if (pulumiFiles.length > 0) signals.push('Pulumi IaC configuration');
    if (ansibleFiles.length > 0) signals.push('Ansible automation configuration');
  } else {
    recommendations.push({
      points: 10,
      pillar: 'IaC',
      message: 'Add Terraform (*.tf) or Pulumi/CloudFormation templates for cloud provisioning'
    });
  }

  const hasOrchestration = k8sManifests.length > 0 || helmFiles.length > 0 || composeFiles.length > 0;
  if (hasOrchestration) {
    score += 6;
    if (k8sManifests.length > 0) {
      signals.push(`Kubernetes manifests (${k8sManifests.length} file${k8sManifests.length > 1 ? 's' : ''})`);
      const k8sContent = k8sManifests.map((f) => ctx.read(f) || '').join('\n');
      if (!/livenessProbe|readinessProbe/i.test(k8sContent) || !/resources\s*:/i.test(k8sContent)) {
        recommendations.push({
          points: 1,
          pillar: 'IaC',
          message: 'Add resource limits and liveness/readiness probes to Kubernetes manifests'
        });
      }
    }
    if (helmFiles.length > 0) signals.push('Helm chart');
    if (composeFiles.length > 0) signals.push('Docker Compose orchestration');
  } else {
    recommendations.push({
      points: 6,
      pillar: 'IaC',
      message: 'Add docker-compose.yml or Kubernetes manifests for multi-service orchestration'
    });
  }

  const hasEnvSeparation =
    ctx.files.some((f) => /(^|\/)(environments|envs|overlays)\//i.test(f) || /\.tfvars$/i.test(f)) ||
    kustomizeFiles.length > 0;

  if (hasEnvSeparation) {
    score += 4;
    signals.push('Environment separation (tfvars/overlays/envs)');
  } else {
    recommendations.push({
      points: 4,
      pillar: 'IaC',
      message: 'Separate environment configs (e.g., dev/prod .tfvars or Kustomize overlays)'
    });
  }

  return {
    id: 'iac',
    label: 'Infrastructure as Code',
    score,
    maxScore: 20,
    signals,
    recommendations
  };
}

module.exports = { detectIac };
