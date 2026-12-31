import { lazy, Suspense, useState } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getToken, setToken } from './services/api';

const AuthPage = lazy(() => import('./pages/AuthPage'));
const RolesPage = lazy(() => import('./pages/RolesPage'));
const JobDescriptionsPage = lazy(() => import('./pages/JobDescriptionsPage'));
const ResumePage = lazy(() => import('./pages/ResumePage'));
const RepositoriesPage = lazy(() => import('./pages/RepositoriesPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));

interface HealthPayload {
  success: boolean;
  data?: { status: string; service: string };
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
      <section className="rounded-2xl border border-slate-800 bg-slate-900/75 p-8">
        <p className="mb-3 inline-block rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-sky-300">
          RoleReady Full-Stack Platform
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Know where you stand. Understand what you&apos;re missing.
        </h1>
        <p className="mt-3 max-w-2xl text-slate-300">
          Evidence-based career readiness platform evaluating resumes, job descriptions, and real GitHub repositories against structured role requirements.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3 text-sm">
          <Link
            to="/auth"
            className="rounded-lg bg-gradient-to-r from-sky-500 to-indigo-500 px-5 py-2.5 font-semibold text-white hover:opacity-95"
          >
            Get Started
          </Link>
          <Link
            to="/roles"
            className="rounded-lg border border-slate-700 px-5 py-2.5 font-semibold text-slate-200 hover:border-sky-400"
          >
            Explore Roles
          </Link>
          <span className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-slate-200">
            API:{' '}
            {isLoading && <span className="text-amber-300">Checking...</span>}
            {isError && <span className="text-rose-400">Offline</span>}
            {data?.success && <span className="text-emerald-400">Online</span>}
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
  const [signedIn, setSignedIn] = useState(Boolean(getToken()));

  function handleLogout() {
    setToken(null);
    setSignedIn(false);
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-10 border-b border-slate-800 bg-slate-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <Link to="/" className="flex items-center gap-2 font-bold text-white">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-sky-400 to-indigo-500 text-xs font-extrabold text-white">
              RR
            </span>
            <span>RoleReady</span>
          </Link>
          <nav className="flex flex-wrap items-center gap-4 text-sm text-slate-300">
            <Link to="/roles" className="hover:text-white">Roles</Link>
            <Link to="/job-descriptions" className="hover:text-white">Job Descriptions</Link>
            <Link to="/resume" className="hover:text-white">Resume</Link>
            <Link to="/repositories" className="hover:text-white">Repositories</Link>
            <Link to="/dashboard" className="hover:text-white">Dashboard</Link>
            {signedIn ? (
              <button type="button" onClick={handleLogout} className="rounded-lg border border-slate-700 px-3 py-1 text-xs hover:text-white">
                Logout
              </button>
            ) : (
              <Link to="/auth" className="rounded-lg bg-sky-500 px-3 py-1 text-xs font-semibold text-white hover:bg-sky-400">
                Sign In
              </Link>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-10">
        <Suspense fallback={<p className="text-sm text-slate-400">Loading view...</p>}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/auth" element={<AuthPage onAuth={() => setSignedIn(true)} />} />
            <Route path="/roles" element={<RolesPage />} />
            <Route path="/job-descriptions" element={<JobDescriptionsPage />} />
            <Route path="/resume" element={<ResumePage />} />
            <Route path="/repositories" element={<RepositoriesPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
          </Routes>
        </Suspense>
      </main>
    </div>
  );
}
