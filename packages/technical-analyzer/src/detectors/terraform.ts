import path from 'node:path';
import type { RepoContext } from '../common/walker.js';
import { runTerraformFmtCheck } from '../validators/runner.js';
import type { TechnicalFinding } from './types.js';

export function analyzeTerraform(ctx: RepoContext, runValidators: boolean): TechnicalFinding[] {
  const now = new Date().toISOString();
  const findings: TechnicalFinding[] = [];
  const tfFiles = ctx.files.filter((f) => /\.tf$/i.test(f));
  if (tfFiles.length === 0) return findings;

  const combined = tfFiles.map((f) => ctx.read(f) || '').join('\n');
  const hasRequiredVersion = /required_version/i.test(combined);
  const hasRemoteBackend = /\bbackend\s+"(s3|gcs|azurerm|remote|consul)"/i.test(combined);
  const hasVariables = ctx.files.some((f) => /(^|\/)variables\.tf$/i.test(f));
  const hasOutputs = ctx.files.some((f) => /(^|\/)outputs\.tf$/i.test(f));
  const hasTfvars = ctx.files.some((f) => /\.tfvars$/i.test(f));

  const targetDir = path.dirname(path.join(ctx.rootDir, tfFiles[0]));

  findings.push({
    skillId: 'terraform-iac',
    category: 'terraform',
    severity: !hasRequiredVersion || !hasRemoteBackend ? 'medium' : 'info',
    filePath: tfFiles[0],
    evidenceLevel: 'structurally_inspected',
    detectionMethod: 'terraform_static_inspection',
    validatorName: null,
    validatorVersion: null,
    validationResult: 'not_applicable',
    explanation: `Terraform detected (${tfFiles.length} .tf files): required_version=${hasRequiredVersion}, remote_backend=${hasRemoteBackend}, variables=${hasVariables}, outputs=${hasOutputs}, tfvars=${hasTfvars}.`,
    remediation: !hasRemoteBackend
      ? 'Configure a remote Terraform state backend with locking (e.g., S3 + DynamoDB) and pin required_version.'
      : 'Keep provider versions pinned and run terraform plan in CI before applying.',
    excerpt: `${tfFiles.length} Terraform file(s) inspected`,
    timestamp: now
  });

  if (runValidators) {
    const fmt = runTerraformFmtCheck(targetDir);
    findings.push({
      skillId: 'terraform-iac',
      category: 'terraform',
      severity: fmt.status === 'failed' ? 'low' : 'info',
      filePath: path.dirname(tfFiles[0]),
      evidenceLevel: fmt.status === 'passed' ? 'validated' : fmt.status === 'failed' ? 'failed' : 'detected',
      detectionMethod: 'external_validator',
      validatorName: fmt.tool,
      validatorVersion: fmt.version,
      validationResult: fmt.status,
      explanation: `${fmt.summary} (Note: terraform apply is never executed during repository analysis.)`,
      remediation: fmt.status === 'failed' ? 'Run `terraform fmt -recursive` to normalize formatting.' : 'No action required.',
      excerpt: fmt.rawOutput.slice(0, 240),
      timestamp: now
    });
  }

  return findings;
}
