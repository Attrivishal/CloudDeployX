import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  apiFetch,
  type JobDescriptionRecord,
  type RoleSummary
} from '../services/api';

const MIN_CHARS = 20;
const MAX_CHARS = 50_000;

export default function JobDescriptionsPage() {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [roleId, setRoleId] = useState('junior-devops-engineer');
  const [selected, setSelected] = useState<JobDescriptionRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rolesQuery = useQuery<RoleSummary[]>({
    queryKey: ['roles', 'all'],
    queryFn: () => apiFetch<RoleSummary[]>('/api/v1/roles')
  });

  const savedQuery = useQuery<JobDescriptionRecord[]>({
    queryKey: ['job-descriptions'],
    queryFn: () => apiFetch<JobDescriptionRecord[]>('/api/v1/job-descriptions')
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (trimmed.length < MIN_CHARS) {
      setError(`Job description must be at least ${MIN_CHARS} characters.`);
      return;
    }
    if (trimmed.length > MAX_CHARS) {
      setError(`Job description must not exceed ${MAX_CHARS.toLocaleString()} characters.`);
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const created = await apiFetch<JobDescriptionRecord>('/api/v1/job-descriptions', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim() || undefined,
          text: trimmed,
          roleId: roleId || undefined
        })
      });
      setSelected(created);
      savedQuery.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze job description.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectSaved(id: string) {
    setError(null);
    setLoadingDetail(true);
    try {
      const record = await apiFetch<JobDescriptionRecord>(`/api/v1/job-descriptions/${id}`);
      setSelected(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load saved job description.');
    } finally {
      setLoadingDetail(false);
    }
  }

  const charCount = text.length;
  const targetRoleId = selected?.roleComparison?.roleId || roleId;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Job Description Intelligence</h1>
        <p className="text-sm text-slate-400">
          Paste a real job description to extract required vs. preferred skills, detect seniority, and compare against provisional RoleReady role definitions.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/75 p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label htmlFor="jd-title" className="mb-1 block text-xs font-medium text-slate-300">
              Job Title (optional)
            </label>
            <input
              id="jd-title"
              type="text"
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Junior DevOps Engineer"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label htmlFor="jd-role" className="mb-1 block text-xs font-medium text-slate-300">
              Compare Against RoleReady Role
            </label>
            <select
              id="jd-role"
              value={roleId}
              onChange={(e) => setRoleId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            >
              {(rolesQuery.data || []).map((r) => (
                <option key={r.role_id} value={r.role_id}>
                  {r.title} ({r.domain} · {r.seniority})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="jd-text" className="font-medium text-slate-300">
              Job Description Text
            </label>
            <span className={charCount > 0 && charCount < MIN_CHARS ? 'text-amber-300' : 'text-slate-400'}>
              {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()} chars (min {MIN_CHARS})
            </span>
          </div>
          <textarea
            id="jd-text"
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste the full job description including requirements and nice-to-have sections..."
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-400"
          />
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-gradient-to-r from-sky-500 to-indigo-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
          >
            {loading ? 'Analyzing...' : 'Analyze Job Description'}
          </button>
          {text.length === 0 && (
            <span className="text-xs text-slate-400">
              Include headings like &quot;Requirements&quot; and &quot;Nice to have&quot; for sharper classification.
            </span>
          )}
        </div>
      </form>

      {loadingDetail && <p className="text-sm text-slate-400">Loading saved job description...</p>}

      {selected && (
        <section className="space-y-5 rounded-2xl border border-sky-500/40 bg-slate-900/85 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-white">
                {selected.title || 'Untitled Job Description'}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Detected Seniority:{' '}
                <span className="rounded bg-slate-800 px-2 py-0.5 font-semibold uppercase text-sky-300">
                  {selected.detectedSeniority || 'unspecified'}
                </span>{' '}
                · Saved {new Date(selected.createdAt).toLocaleString()}
              </p>
            </div>

            <Link
              to={`/dashboard?roleId=${encodeURIComponent(targetRoleId)}&jdId=${encodeURIComponent(selected.id)}`}
              className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-400"
            >
              Start Assessment for This Role
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <h3 className="text-sm font-semibold text-white">
                Required Skills ({selected.requiredSkills.length})
              </h3>
              {selected.requiredSkills.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">No taxonomy skills matched under required sections.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {selected.requiredSkills.map((s) => (
                    <li key={s.skillId} className="rounded border border-slate-800/80 bg-slate-900/60 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-white">{s.skillName}</span>
                        <span className="font-mono text-[11px] text-slate-400">{s.matchedAliases.join(', ')}</span>
                      </div>
                      {s.excerpts[0] && (
                        <p className="mt-1 text-xs text-slate-400">{s.excerpts[0]}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <h3 className="text-sm font-semibold text-white">
                Preferred Skills ({selected.preferredSkills.length})
              </h3>
              {selected.preferredSkills.length === 0 ? (
                <p className="mt-2 text-xs text-slate-400">No optional or preferred skills detected.</p>
              ) : (
                <ul className="mt-3 space-y-2 text-sm">
                  {selected.preferredSkills.map((s) => (
                    <li key={s.skillId} className="rounded border border-slate-800/80 bg-slate-900/60 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-white">{s.skillName}</span>
                        <span className="font-mono text-[11px] text-slate-400">{s.matchedAliases.join(', ')}</span>
                      </div>
                      {s.excerpts[0] && (
                        <p className="mt-1 text-xs text-slate-400">{s.excerpts[0]}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {selected.roleComparison && (
            <div className="rounded-xl border border-amber-500/30 bg-slate-950/80 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-white">
                    Role Comparison: {selected.roleComparison.title}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {selected.roleComparison.domain} · {selected.roleComparison.seniority} · v{selected.roleComparison.version}{' '}
                    {selected.roleComparison.provisional ? '(provisional weights)' : ''}
                  </p>
                </div>
                <div className="flex gap-3 text-sm">
                  <span className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-1 font-semibold text-sky-300">
                    Match: {selected.roleComparison.matchScore}%
                  </span>
                  <span className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 text-slate-200">
                    Coverage: {selected.roleComparison.coveragePercent}%
                  </span>
                </div>
              </div>

              <p className="mt-3 text-xs text-amber-200">
                {selected.roleComparison.explanation} Provisional alignment metric only — not a prediction of hiring or interview success.
              </p>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
                    Matched Requirements ({selected.roleComparison.matchedSkills.length})
                  </h4>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selected.roleComparison.matchedSkills.map((id) => (
                      <span key={id} className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-xs text-emerald-200">
                        {id}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-rose-300">
                    Missing / Unmatched ({selected.roleComparison.missingSkills.length})
                  </h4>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {selected.roleComparison.missingSkills.map((m) => (
                      <span key={m.skillId} className="rounded bg-rose-500/15 px-2 py-0.5 font-mono text-xs text-rose-200">
                        {m.skillId} ({m.importance})
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6">
        <h2 className="text-lg font-semibold text-white">Saved Job Descriptions</h2>
        {savedQuery.isLoading && <p className="mt-2 text-sm text-slate-400">Loading saved job descriptions...</p>}
        {savedQuery.isError && (
          <p className="mt-2 text-sm text-rose-300">
            {(savedQuery.error as Error).message || 'Could not load saved job descriptions.'}
          </p>
        )}
        {!savedQuery.isLoading && !savedQuery.isError && (savedQuery.data || []).length === 0 && (
          <p className="mt-2 text-sm text-slate-400">No saved job descriptions yet. Paste one above to get started.</p>
        )}
        <div className="mt-3 space-y-2">
          {(savedQuery.data || []).map((jd) => (
            <button
              key={jd.id}
              type="button"
              onClick={() => handleSelectSaved(jd.id)}
              className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-3 text-left text-sm transition ${
                selected?.id === jd.id
                  ? 'border-sky-400 bg-slate-800/80'
                  : 'border-slate-800 bg-slate-950/70 hover:border-slate-600'
              }`}
            >
              <div>
                <span className="font-semibold text-white">{jd.title || 'Untitled Job Description'}</span>
                <span className="ml-2 text-xs text-slate-400">
                  {new Date(jd.createdAt).toLocaleString()}
                </span>
              </div>
              <span className="text-xs uppercase text-sky-300">
                {jd.detectedSeniority || 'unspecified'} · {jd.requiredSkills.length} req / {jd.preferredSkills.length} pref
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
