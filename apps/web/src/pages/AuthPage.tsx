import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, setToken } from '../services/api';

interface AuthResponse {
  token: string;
  user: { id: string; email: string; fullName: string };
}

export default function AuthPage({ onAuth }: { onAuth: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const path = mode === 'register' ? '/api/v1/auth/register' : '/api/v1/auth/login';
      const body = mode === 'register' ? { email, password, fullName } : { email, password };
      const data = await apiFetch<AuthResponse>(path, {
        method: 'POST',
        body: JSON.stringify(body)
      });
      setToken(data.token);
      onAuth();
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900/75 p-8">
      <h1 className="text-2xl font-bold text-white">
        {mode === 'register' ? 'Create your RoleReady account' : 'Sign in to RoleReady'}
      </h1>
      <p className="mt-1 text-sm text-slate-400">
        Evaluate resumes, repositories, and role alignment with explainable evidence.
      </p>

      <div className="mt-5 flex gap-2 rounded-lg bg-slate-950 p-1">
        {(['register', 'login'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMode(tab)}
            className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition ${
              mode === tab ? 'bg-sky-500 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab === 'register' ? 'Register' : 'Login'}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {mode === 'register' && (
          <div>
            <label htmlFor="auth-full-name" className="mb-1 block text-xs font-medium text-slate-300">Full Name</label>
            <input
              id="auth-full-name"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
              placeholder="Vishal Attri"
            />
          </div>
        )}
        <div>
          <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-slate-300">Email</label>
          <input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            placeholder="you@example.com"
          />
        </div>
        <div>
          <label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-slate-300">Password</label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={mode === 'register' ? 10 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            placeholder={mode === 'register' ? 'Minimum 10 characters' : 'Your password'}
          />
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-gradient-to-r from-sky-500 to-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-95 disabled:opacity-60"
        >
          {loading ? 'Please wait...' : mode === 'register' ? 'Create Account' : 'Sign In'}
        </button>
      </form>
    </div>
  );
}
