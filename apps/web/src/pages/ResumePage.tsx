import { useState, type FormEvent } from 'react';
import { apiFetch, type ResumeSummary } from '../services/api';

interface ResumeAnalysis {
  resumeId: string;
  originalName: string;
  fileType: string;
  missingSections: string[];
  feedback: string[];
  skills: Array<{
    skillId: string;
    skillName: string;
    evidenceKind: string;
    foundInSections: string[];
    supportingExcerpts: string[];
  }>;
}

export default function ResumePage() {
  const [file, setFile] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<ResumeSummary | null>(null);
  const [analysis, setAnalysis] = useState<ResumeAnalysis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError(null);
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const saved = await apiFetch<ResumeSummary>('/api/v1/resumes', {
        method: 'POST',
        body: formData
      });
      setUploaded(saved);
      const result = await apiFetch<ResumeAnalysis>(`/api/v1/resumes/${saved.id}/analyze`, {
        method: 'POST'
      });
      setAnalysis(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Resume Upload &amp; Analysis</h1>
        <p className="text-sm text-slate-400">
          Validates PDF/DOCX magic bytes (max 5 MB), extracts real sections, and distinguishes explicit evidence from unverified claims.
        </p>
      </div>

      <form onSubmit={handleUpload} className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6">
        <div className="flex flex-wrap items-center gap-4">
          <input
            aria-label="Resume file"
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="text-sm text-slate-300 file:mr-4 file:rounded-lg file:border-0 file:bg-slate-800 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-slate-700"
          />
          <button
            type="submit"
            disabled={!file || loading}
            className="rounded-lg bg-sky-500 px-5 py-2 text-sm font-semibold text-white transition hover:bg-sky-400 disabled:opacity-50"
          >
            {loading ? 'Extracting & Analyzing...' : 'Upload & Analyze'}
          </button>
        </div>
        {error && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
            {error}
          </div>
        )}
      </form>

      {uploaded && analysis && (
        <div className="space-y-6">
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
            Analyzed <strong>{uploaded.originalName}</strong> ({uploaded.fileType.toUpperCase()},{' '}
            {(uploaded.sizeBytes / 1024).toFixed(1)} KB) · SHA-256: <code className="text-xs">{uploaded.sha256.slice(0, 16)}...</code>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6">
            <h2 className="text-lg font-semibold text-white">Extracted Skills &amp; Evidence Status</h2>
            <div className="mt-4 space-y-2">
              {analysis.skills.map((s) => (
                <div key={s.skillId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-4 py-3 text-sm">
                  <div>
                    <span className="font-medium text-white">{s.skillName}</span>
                    <span className="ml-2 text-xs text-slate-400">({s.foundInSections.join(', ')})</span>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      s.evidenceKind === 'explicit_evidence'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : s.evidenceKind === 'claimed_unverified'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-sky-500/15 text-sky-300'
                    }`}
                  >
                    {s.evidenceKind}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {analysis.feedback.length > 0 && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-6">
              <h2 className="text-lg font-semibold text-white">Actionable Feedback</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-300">
                {analysis.feedback.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
