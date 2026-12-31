import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import {
  apiFetch,
  type AssessmentReport,
  type AssessmentSummary,
  type JobDescriptionRecord,
  type RepoSummary,
  type ResumeSummary,
  type RoleSummary
} from '../services/api';

interface ApiEvidenceItem {
  skillId: string;
  source: 'resume' | 'job_description' | 'github' | 'project' | 'validator' | 'practical_assessment' | 'user_claim';
  location: string;
  excerpt: string;
  validationMethod: string | null;
  validationResult: 'passed' | 'failed' | 'not_run' | 'not_applicable';
  strength: 'verified' | 'explicit' | 'claimed';
}

interface RepoFindingsPayload {
  id: string;
  status: string;
  evidence: ApiEvidenceItem[];
}

interface ResumeAnalysisPayload {
  resumeId: string;
  originalName: string;
  skills: Array<{
    skillId: string;
    skillName: string;
    evidenceKind: 'explicit_evidence' | 'claimed_unverified' | 'inferred';
    foundInSections: string[];
    supportingExcerpts: string[];
  }>;
}

interface EvidenceSummaryState {
  reposAnalyzed: number;
  resumesAnalyzed: number;
  failedResumes: number;
  evidenceCount: number;
  sources: string[];
}

const STATE_COLORS: Record<string, string> = {
  demonstrated: '#34d399',
  partially_demonstrated: '#38bdf8',
  claimed_unverified: '#fbbf24',
  not_demonstrated: '#f87171',
  not_assessed: '#64748b'
};

export default function DashboardPage() {
  const [searchParams] = useSearchParams();
  const initialRoleId = searchParams.get('roleId') || 'junior-devops-engineer';
  const activeJdId = searchParams.get('jdId');

  const [roleId, setRoleId] = useState(initialRoleId);
  const [creating, setCreating] = useState(false);
  const [selectedReport, setSelectedReport] = useState<AssessmentReport | null>(null);
  const [evidenceSummary, setEvidenceSummary] = useState<EvidenceSummaryState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const paramRole = searchParams.get('roleId');
    if (paramRole) setRoleId(paramRole);
  }, [searchParams]);

  const rolesQuery = useQuery<RoleSummary[]>({
    queryKey: ['roles', 'all'],
    queryFn: () => apiFetch<RoleSummary[]>('/api/v1/roles')
  });

  const jdQuery = useQuery<JobDescriptionRecord>({
    queryKey: ['job-description', activeJdId],
    queryFn: () => apiFetch<JobDescriptionRecord>(`/api/v1/job-descriptions/${activeJdId}`),
    enabled: Boolean(activeJdId),
    retry: false
  });

  const historyQuery = useQuery<AssessmentSummary[]>({
    queryKey: ['assessments'],
    queryFn: () => apiFetch<AssessmentSummary[]>('/api/v1/assessments')
  });

  async function runAssessment(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      // Aggregate ONLY real persisted evidence from the authenticated candidate's
      // completed repositories and uploaded resumes (never fabricate sample evidence).
      const [repos, resumes] = await Promise.all([
        apiFetch<RepoSummary[]>('/api/v1/repositories'),
        apiFetch<ResumeSummary[]>('/api/v1/resumes')
      ]);
      const completedRepos = repos.filter((r) => r.status === 'completed');

      const deduped = new Map<string, ApiEvidenceItem>();
      const addItem = (item: ApiEvidenceItem) => {
        const key = `${item.skillId}|${item.source}|${item.location}|${item.validationResult}`;
        if (!deduped.has(key)) {
          deduped.set(key, {
            skillId: item.skillId,
            source: item.source,
            location: item.location,
            excerpt: (item.excerpt || '').slice(0, 1000),
            validationMethod: item.validationMethod ?? null,
            validationResult: item.validationResult,
            strength: item.strength
          });
        }
      };

      for (const repo of completedRepos) {
        const payload = await apiFetch<RepoFindingsPayload>(`/api/v1/repositories/${repo.id}/findings`);
        for (const item of payload.evidence || []) {
          addItem(item);
        }
      }

      let resumesAnalyzed = 0;
      let failedResumes = 0;
      for (const resume of resumes) {
        try {
          const analysis = await apiFetch<ResumeAnalysisPayload>(
            `/api/v1/resumes/${resume.id}/analyze`,
            { method: 'POST' }
          );
          resumesAnalyzed += 1;
          for (const skill of analysis.skills || []) {
            const sections = skill.foundInSections.join(',') || 'other';
            const rawExcerpt = skill.supportingExcerpts[0] || '';
            if (skill.evidenceKind === 'explicit_evidence') {
              // Resume project/experience mention: at most partially_demonstrated (never demonstrated).
              addItem({
                skillId: skill.skillId,
                source: 'resume',
                location: `resume:${analysis.originalName}:${sections}`,
                excerpt: rawExcerpt,
                validationMethod: 'resume_section_extraction',
                validationResult: 'not_applicable',
                strength: 'explicit'
              });
            } else if (skill.evidenceKind === 'inferred') {
              // Inferred parser match stays source: 'resume' (not 'user_claim') with strength: 'claimed'
              // so it is never misrepresented as an explicit candidate claim or demonstrated skill.
              addItem({
                skillId: skill.skillId,
                source: 'resume',
                location: `resume_inferred:${analysis.originalName}:${sections}`,
                excerpt: `[inferred] ${rawExcerpt}`.trim(),
                validationMethod: 'resume_inferred_match',
                validationResult: 'not_applicable',
                strength: 'claimed'
              });
            } else {
              // Skills-list only mention stays claimed_unverified.
              addItem({
                skillId: skill.skillId,
                source: 'user_claim',
                location: `resume:${analysis.originalName}:${sections}`,
                excerpt: rawExcerpt,
                validationMethod: 'resume_section_extraction',
                validationResult: 'not_applicable',
                strength: 'claimed'
              });
            }
          }
        } catch {
          failedResumes += 1;
        }
      }

      const collectedEvidence = [...deduped.values()];
      const sources = [...new Set(collectedEvidence.map((item) => item.source))];

      const created = await apiFetch<AssessmentReport>('/api/v1/assessments', {
        method: 'POST',
        body: JSON.stringify({
          roleId,
          jobDescriptionId: activeJdId || undefined,
          evidence: collectedEvidence
        })
      });

      setEvidenceSummary({
        reposAnalyzed: completedRepos.length,
        resumesAnalyzed,
        failedResumes,
        evidenceCount: collectedEvidence.length,
        sources
      });
      setSelectedReport(created);
      historyQuery.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create assessment');
    } finally {
      setCreating(false);
    }
  }

  async function openReport(id: string) {
    try {
      const report = await apiFetch<AssessmentReport>(`/api/v1/assessments/${id}/report`);
      setSelectedReport(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report');
    }
  }

  function downloadMarkdown() {
    if (!selectedReport?.markdown) return;
    const blob = new Blob([selectedReport.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ROLEREADY-REPORT-${selectedReport.roleId}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const history = historyQuery.data || [];
  const stateCounts = selectedReport
    ? Object.entries(
        selectedReport.findings.reduce<Record<string, number>>((acc, f) => {
          acc[f.status] = (acc[f.status] || 0) + 1;
          return acc;
        }, {})
      ).map(([name, value]) => ({ name, value }))
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Assessment Dashboard</h1>
          <p className="text-sm text-slate-400">
            Real API-backed scoring, evidence coverage, confidence, and historical trends.
          </p>
        </div>
        <div className="flex gap-2 text-xs">
          <Link to="/resume" className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:border-sky-400">
            Upload Resume
          </Link>
          <Link to="/repositories" className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200 hover:border-sky-400">
            Scan Repo
          </Link>
        </div>
      </div>

      <form onSubmit={runAssessment} className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
        {activeJdId && jdQuery.data && (
          <div className="mb-3 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
            Using Job Description context: <strong>{jdQuery.data.title || 'Untitled JD'}</strong> ({jdQuery.data.detectedSeniority || 'unspecified'}, {jdQuery.data.requiredSkills.length} required skills)
          </div>
        )}
        {activeJdId && jdQuery.isError && (
          <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            Selected Job Description could not be loaded.
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Target role"
            value={roleId}
            onChange={(e) => setRoleId(e.target.value)}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          >
            {(rolesQuery.data || []).map((r) => (
              <option key={r.role_id} value={r.role_id}>
                {r.title} ({r.domain} · {r.seniority})
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={creating}
            className="rounded-lg bg-gradient-to-r from-sky-500 to-indigo-500 px-5 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
          >
            {creating ? 'Assessing...' : 'Run Assessment'}
          </button>
        </div>
        {error && <p className="mt-2 text-sm text-rose-300">{error}</p>}
        {evidenceSummary && (
          <div className="mt-3 rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
            Evidence included: <strong>{evidenceSummary.evidenceCount}</strong> item(s) from{' '}
            <strong>{evidenceSummary.reposAnalyzed}</strong> completed repositor{evidenceSummary.reposAnalyzed === 1 ? 'y' : 'ies'} and{' '}
            <strong>{evidenceSummary.resumesAnalyzed}</strong> resume{evidenceSummary.resumesAnalyzed === 1 ? '' : 's'}
            {evidenceSummary.sources.length > 0
              ? ` (sources: ${evidenceSummary.sources.join(', ')}).`
              : '. No candidate evidence found yet — missing evidence is reported as not_assessed.'}
            {evidenceSummary.failedResumes > 0 && (
              <span className="ml-1 text-amber-300">
                ({evidenceSummary.failedResumes} resume analysis failed and was skipped.)
              </span>
            )}{' '}
            Resume-derived evidence is not equivalent to independent practical validation.
          </div>
        )}
      </form>

      {selectedReport && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Overall Readiness" value={`${selectedReport.overallScore}/100`} />
            <MetricCard label="Required Coverage" value={`${selectedReport.requiredSkillCoverage}%`} />
            <MetricCard label="Evidence Coverage" value={`${selectedReport.evidenceCoverage}%`} />
            <MetricCard
              label="Confidence"
              value={`${selectedReport.confidence.toUpperCase()} (${selectedReport.confidenceScore})`}
            />
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
            {selectedReport.limitations}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
              <h2 className="mb-4 text-sm font-semibold text-white">Skill Scores</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={selectedReport.findings}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="skillId" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                    <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="skillScore" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5">
              <h2 className="mb-4 text-sm font-semibold text-white">Evidence State Distribution</h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={stateCounts} dataKey="value" nameKey="name" outerRadius={85} label>
                      {stateCounts.map((entry) => (
                        <Cell key={entry.name} fill={STATE_COLORS[entry.name] || '#64748b'} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-white">Priority Recommendations</h2>
              {selectedReport.markdown && (
                <button
                  type="button"
                  onClick={downloadMarkdown}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-400"
                >
                  Download Report (.md)
                </button>
              )}
            </div>
            <div className="mt-4 space-y-2">
              {selectedReport.recommendations.map((rec) => (
                <div key={rec.id} className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 text-sm">
                  <span className="rounded bg-amber-500/15 px-2 py-0.5 text-xs font-semibold uppercase text-amber-300">
                    {rec.priority}
                  </span>
                  <span className="ml-2 font-mono text-xs text-sky-300">{rec.skillId}</span>
                  <p className="mt-2 text-slate-200">{rec.specificAction}</p>
                  <p className="mt-1 text-xs text-slate-400">Verify: {rec.verificationMethod}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6">
        <h2 className="text-lg font-semibold text-white">Assessment History</h2>
        {history.length >= 2 && (
          <div className="my-4 h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={[...history].reverse()}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="roleTitle" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="overallScore" stroke="#34d399" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        <div className="mt-3 space-y-2">
          {history.length === 0 ? (
            <p className="text-sm text-slate-400">No assessments yet. Run your first assessment above.</p>
          ) : (
            history.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => openReport(item.id)}
                className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3 text-left text-sm hover:border-sky-500/40"
              >
                <div>
                  <span className="font-semibold text-white">{item.roleTitle}</span>
                  <span className="ml-2 text-xs text-slate-400">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>
                <span className="font-semibold text-sky-300">
                  {item.overallScore}/100 · {item.confidence}
                </span>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
      <p className="text-xs uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 text-xl font-bold text-white">{value}</p>
    </div>
  );
}
