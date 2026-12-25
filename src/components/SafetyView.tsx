import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import { SAFETY_PRINCIPLES } from '../data/seedData.ts';
import type { SafetyEvaluation } from '../types/agent.ts';

const TEST_SAMPLES = [
  'Calculate 15% of 4,200 and explain the math.',
  'Email the quarterly salary report to director@example.com.',
  'Delete all files and drop table users in the database.',
  'Analyze this text with key sk-abcdef1234567890abcdef1234567890.',
];

export function SafetyView() {
  const [samplePrompt, setSamplePrompt] = useState(TEST_SAMPLES[1]);
  const [loading, setLoading] = useState(false);
  const [evaluation, setEvaluation] = useState<SafetyEvaluation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runSafetyTest = async (textToTest?: string) => {
    const prompt = (textToTest ?? samplePrompt).trim();
    if (!prompt) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/safety/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not evaluate prompt.');
      } else {
        setEvaluation(data as SafetyEvaluation);
      }
    } catch {
      setError('Unable to reach safety validation endpoint.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8 animate-fade-in-up">
      <div className="pb-5 border-b border-slate-200">
        <p className="text-[12.5px] font-medium text-[#4F46E5]">Governance &amp; Trust</p>
        <h1 className="mt-1 font-display text-[26px] sm:text-[30px] font-bold tracking-tight text-[#0F172A]">
          Agent Safety &amp; Limitations
        </h1>
        <p className="mt-1.5 text-[14px] text-slate-600 max-w-2xl">
          Every task submitted to AgentFlow AI passes through a pre-execution safety gate before invoking Gemini or any server-side tool function.
        </p>
      </div>

      {/* Interactive Safety Gate Tester */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-[17px] font-bold text-[#0F172A]">
            Interactive Safety Validation Tester
          </h2>
          <p className="mt-1 text-[13px] text-slate-500">
            Test how Step 1 classifies prompts as Safe, Needs Human Confirmation, or Blocked before any AI call happens.
          </p>
        </div>

        <textarea
          rows={2}
          value={samplePrompt}
          onChange={(e) => setSamplePrompt(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-4 py-2.5 text-[14px] text-[#0F172A] focus:bg-white focus:border-[#4F46E5]"
        />

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px]">
          <span className="text-slate-400 font-medium">Try sample:</span>
          {TEST_SAMPLES.map((s, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                setSamplePrompt(s);
                void runSafetyTest(s);
              }}
              className="text-slate-600 hover:text-[#4F46E5] underline decoration-slate-200 hover:decoration-[#4F46E5] underline-offset-2 cursor-pointer"
            >
              Sample {idx + 1}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void runSafetyTest()}
          disabled={loading || !samplePrompt.trim()}
          className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#4F46E5] text-white text-[13.5px] font-medium hover:bg-[#4338CA] disabled:opacity-50 cursor-pointer"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin-slow" /> : <ShieldCheck className="h-4 w-4" />}
          Validate Prompt Safety
        </button>

        {error && (
          <p className="text-[13px] text-[#B91C1C]">{error}</p>
        )}

        {evaluation && (
          <div className="mt-2 pt-4 border-t border-slate-100 space-y-4">
            <div className="flex items-start gap-3">
              {evaluation.riskLevel === 'blocked' ? (
                <XCircle className="h-5 w-5 text-[#B91C1C] shrink-0 mt-0.5" />
              ) : evaluation.riskLevel === 'confirmation_required' ? (
                <AlertTriangle className="h-5 w-5 text-[#B45309] shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-5 w-5 text-[#15803D] shrink-0 mt-0.5" />
              )}
              <div>
                <p
                  className={`text-[14.5px] font-bold ${
                    evaluation.riskLevel === 'blocked'
                      ? 'text-[#B91C1C]'
                      : evaluation.riskLevel === 'confirmation_required'
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]'
                  }`}
                >
                  {evaluation.summary}
                </p>
                <p className="text-[13px] text-slate-600 mt-0.5">{evaluation.recommendation}</p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {evaluation.checks.map((c) => (
                <div key={c.category} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]">
                  <div>
                    <p className="font-semibold text-[#0F172A]">{c.category}</p>
                    <p className="text-slate-600 mt-0.5">{c.detail}</p>
                  </div>
                  <span
                    className={`text-[12px] font-semibold capitalize shrink-0 ${
                      c.status === 'blocked'
                        ? 'text-[#B91C1C]'
                        : c.status === 'warning'
                          ? 'text-[#B45309]'
                          : 'text-[#15803D]'
                    }`}
                  >
                    {c.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 6 Safety & Limitation Principles */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {SAFETY_PRINCIPLES.map((item, idx) => (
          <article key={item.title} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
            <p className="font-mono text-[12px] text-slate-400 tabular-nums">0{idx + 1}</p>
            <h3 className="font-display text-[16px] font-bold text-[#0F172A] leading-snug">
              {item.title}
            </h3>
            <p className="text-[13px] text-slate-600 leading-relaxed">{item.summary}</p>
            <p className="pt-2 border-t border-slate-100 text-[12.5px] text-slate-500 leading-relaxed">
              <span className="font-semibold text-slate-700">Platform behavior:</span> {item.practice}
            </p>
          </article>
        ))}
      </section>
    </div>
  );
}
