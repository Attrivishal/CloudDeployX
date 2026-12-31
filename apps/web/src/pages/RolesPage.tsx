import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, type RoleSummary } from '../services/api';

const DOMAINS = ['all', 'devops', 'cloud', 'software', 'data'];

export default function RolesPage() {
  const [domain, setDomain] = useState('all');
  const [selected, setSelected] = useState<RoleSummary | null>(null);

  const { data: roles = [], isLoading, error } = useQuery<RoleSummary[]>({
    queryKey: ['roles', domain],
    queryFn: () =>
      apiFetch<RoleSummary[]>(domain === 'all' ? '/api/v1/roles' : `/api/v1/roles?domain=${domain}`)
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Role Catalogue</h1>
          <p className="text-sm text-slate-400">
            Versioned provisional role requirements across DevOps, Cloud (AWS/Azure/GCP separate), Software, and Data.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {DOMAINS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDomain(d)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wide transition ${
                domain === d
                  ? 'bg-sky-500 text-white'
                  : 'border border-slate-700 bg-slate-900 text-slate-300 hover:border-sky-500/50'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      {isLoading && <p className="text-slate-400">Loading roles...</p>}
      {error && <p className="text-rose-400">{(error as Error).message}</p>}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {roles.map((role) => (
          <button
            key={role.role_id}
            type="button"
            onClick={() => setSelected(role)}
            className={`rounded-xl border p-5 text-left transition ${
              selected?.role_id === role.role_id
                ? 'border-sky-400 bg-slate-800/80'
                : 'border-slate-800 bg-slate-900/70 hover:border-slate-600'
            }`}
          >
            <div className="flex items-center justify-between text-xs uppercase tracking-wide text-sky-400">
              <span>{role.domain}</span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">{role.seniority}</span>
            </div>
            <h2 className="mt-2 font-semibold text-white">{role.title}</h2>
            <p className="mt-1 text-sm text-slate-400">{role.description}</p>
            <p className="mt-3 text-xs text-slate-500">
              {role.requirements.length} requirements · v{role.version} (provisional)
            </p>
          </button>
        ))}
      </div>

      {selected && (
        <section className="rounded-2xl border border-sky-500/40 bg-slate-900/85 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-white">{selected.title}</h2>
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs text-amber-300">
              Provisional weights · v{selected.version}
            </span>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-4">Skill</th>
                  <th className="py-2 pr-4">Importance</th>
                  <th className="py-2 pr-4">Required Level</th>
                  <th className="py-2 pr-4">Weight</th>
                  <th className="py-2">Acceptable Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-slate-300">
                {selected.requirements.map((req) => (
                  <tr key={req.skill_id}>
                    <td className="py-2.5 pr-4 font-mono text-xs text-white">{req.skill_id}</td>
                    <td className="py-2.5 pr-4">{req.importance}</td>
                    <td className="py-2.5 pr-4">{req.required_level}</td>
                    <td className="py-2.5 pr-4">{Math.round(req.weight * 100)}%</td>
                    <td className="py-2.5 text-xs text-slate-400">{req.acceptable_evidence.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
