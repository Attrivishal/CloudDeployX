import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, type RepoSummary } from '../services/api';

interface RepoFindingsPayload {
  id: string;
  status: string;
  findings: Array<{
    skillId: string;
    category: string;
    severity: string;
    filePath: string;
    evidenceLevel: string;
    validationResult: string;
    explanation: string;
    remediation: string;
  }>;
}

export default function RepositoriesPage() {
  const [url, setUrl] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reposQuery = useQuery<RepoSummary[]>({
    queryKey: ['repositories'],
    queryFn: () => apiFetch<RepoSummary[]>('/api/v1/repositories'),
    refetchInterval: 3000
  });

  const findingsQuery = useQuery<RepoFindingsPayload>({
    queryKey: ['repo-findings', selectedId],
    queryFn: () => apiFetch<RepoFindingsPayload>(`/api/v1/repositories/${selectedId}/findings`),
    enabled: Boolean(selectedId),
    refetchInterval: 2500
  });

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const created = await apiFetch<RepoSummary>('/api/v1/repositories', {
        method: 'POST',
        body: JSON.stringify({ url: url.trim() })
      });
      await apiFetch(`/api/v1/repositories/${created.id}/analyze`, {
        method: 'POST',
        body: JSON.stringify({ runValidators: true })
      });
      setSelectedId(created.id);
      setUrl('');
      reposQuery.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Repository submission failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">GitHub Repositories</h1>
        <p className="text-sm text-slate-400">
          Submit a public GitHub HTTPS URL or owner/repo slug. Analysis runs asynchronously with SSRF protection and secret redaction.
        </p>
      </div>

      <form onSubmit={handleAdd} className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6">
        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://github.com/owner/repo or owner/repo"
            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-white outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-white hover:bg-sky-400 disabled:opacity-50"
          >
            {busy ? 'Submitting...' : 'Submit & Analyze'}
          </button>
        </div>
        {error && <p className="mt-3 text-sm text-rose-300">{error}</p>}
      </form>

      <div className="grid gap-4 md:grid-cols-2">
        {(reposQuery.data || []).map((repo) => (
          <button
            key={repo.id}
            type="button"
            onClick={() => setSelectedId(repo.id)}
            className={`rounded-xl border p-4 text-left transition ${
              selectedId === repo.id ? 'border-sky-400 bg-slate-800/80' : 'border-slate-800 bg-slate-900/70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white">{repo.owner}/{repo.name}</span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-xs uppercase text-sky-300">{repo.status}</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {repo.fileCount} files · {repo.findingsCount} findings · {repo.languages.join(', ') || 'scanning...'}
            </p>
          </button>
        ))}
      </div>

      {findingsQuery.data && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6">
          <h2 className="text-lg font-semibold text-white">
            Technical Findings ({findingsQuery.data.status})
          </h2>
          <div className="mt-4 space-y-2">
            {findingsQuery.data.findings.length === 0 ? (
              <p className="text-sm text-slate-400">No findings recorded yet (analysis may still be running).</p>
            ) : (
              findingsQuery.data.findings.map((f, idx) => (
                <div key={idx} className="rounded-lg border border-slate-800 bg-slate-950/70 p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs text-sky-300">{f.filePath}</span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-200">
                      {f.severity} · {f.evidenceLevel}
                    </span>
                  </div>
                  <p className="mt-2 text-slate-200">{f.explanation}</p>
                  <p className="mt-1 text-xs text-slate-400">Remediation: {f.remediation}</p>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
}
