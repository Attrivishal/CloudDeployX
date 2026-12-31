import { Link, Route, Routes } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

interface HealthPayload {
  success: boolean;
  data?: {
    status: string;
    service: string;
    uptimeSeconds: number;
  };
}

function HomePage() {
  const { data, isLoading, isError } = useQuery<HealthPayload>({
    queryKey: ['api-health'],
    queryFn: async () => {
      const res = await fetch('/api/v1/health');
      if (!res.ok) throw new Error('API unreachable');
      return res.json();
    },
    retry: 1
  });

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-8">
        <p className="mb-3 inline-block rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-sky-300">
          Phase 1 Foundation
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Know where you stand. Understand what you&apos;re missing.
        </h1>
        <p className="mt-3 max-w-2xl text-slate-300">
          RoleReady evaluates resumes, job descriptions, and real GitHub repositories against structured role requirements across DevOps, Cloud, Software, and Data engineering.
        </p>
        <div className="mt-6 flex flex-wrap gap-3 text-sm">
          <span className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-slate-200">
            API Status:{' '}
            {isLoading && <span className="text-amber-300">Checking...</span>}
            {isError && <span className="text-rose-400">Offline (start @roleready/api)</span>}
            {data?.success && <span className="text-emerald-400">Online ({data.data?.status})</span>}
          </span>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[
          { title: 'DevOps Engineering', desc: 'Linux, CI/CD, Docker, Kubernetes, Terraform, Observability, Security.' },
          { title: 'Cloud Engineering', desc: 'AWS, Azure, and GCP assessed separately with IAM, networking, and IaC.' },
          { title: 'Software Development', desc: 'Frontend, Backend, Full-Stack, API design, testing, and architecture.' },
          { title: 'Data & Analytics', desc: 'SQL, Python, ETL/ELT, Airflow, dbt, warehousing, and visualisation.' }
        ].map((domain) => (
          <div key={domain.title} className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <h2 className="font-semibold text-white">{domain.title}</h2>
            <p className="mt-2 text-sm text-slate-400">{domain.desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

export default function App() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-2 font-bold text-white">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-sky-400 to-indigo-500 text-xs font-extrabold text-white">
              RR
            </span>
            <span>RoleReady</span>
          </Link>
          <nav className="flex items-center gap-5 text-sm text-slate-300">
            <Link to="/" className="hover:text-white">Overview</Link>
            <a
              href="https://github.com/Attrivishal/CloudDeployX"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white"
            >
              GitHub
            </a>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10">
        <Routes>
          <Route path="/" element={<HomePage />} />
        </Routes>
      </main>
    </div>
  );
}
