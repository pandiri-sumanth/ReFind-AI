import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Globe,
  ImagePlus,
  KeyRound,
  Loader2,
  PlusCircle,
  Search,
  ShieldAlert,
  Sparkles,
  Users,
} from 'lucide-react';
import type { HealthResponse } from '@shared/types';
import type { NavPage } from '../components/AppShell';
import { api, type AssistantResponse } from '../lib/api';
import { compressImageFile } from '../lib/imageCompress';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  meta?: AssistantResponse;
}

interface HomePageProps {
  onNavigate: (page: NavPage) => void;
  onStartReportWithDraft: (type: 'lost' | 'found', draftText: string, file?: File | null) => void;
  health: HealthResponse | null;
}

export function HomePage({ onNavigate, onStartReportWithDraft, health }: HomePageProps) {
  const [situationText, setSituationText] = useState('');
  const [language, setLanguage] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendPrompt = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    setError(null);
    setLoading(true);
    const historyForApi = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setSituationText('');

    try {
      const res = await api.assistantChat({
        message: trimmed,
        language: language || undefined,
        history: historyForApi,
        image: selectedFile,
      });
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply, meta: res }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach recovery assistant.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendPrompt(situationText);
  };

  const handleActionClick = (
    actionType: AssistantResponse['recommendedActions'][number]['actionType'],
    meta?: AssistantResponse,
  ) => {
    const draft = meta?.draftItems?.[0];
    if (actionType === 'create_lost') {
      onStartReportWithDraft('lost', draft?.description || '', selectedFile);
    } else if (actionType === 'create_found') {
      onStartReportWithDraft('found', draft?.description || '', selectedFile);
    } else if (actionType === 'open_authority') {
      onNavigate('authority');
    } else if (actionType === 'open_access') {
      onNavigate('access');
    } else if (actionType === 'open_cases') {
      onNavigate('cases');
    } else if (actionType === 'open_investigations') {
      onNavigate('investigations');
    }
  };

  return (
    <div className="space-y-8">
      <section className="mx-auto max-w-[780px]">
        <div className="text-xs font-bold tracking-[2px] text-[#08766a] uppercase">
          Your recovery assistant
        </div>
        <h1 className="mt-2.5 text-3xl leading-tight font-extrabold tracking-tight text-[#123a55] sm:text-5xl">
          Lost something?
          <br />
          Start here.
        </h1>
        <p className="mt-3 text-base text-[#516276]">
          Describe any situation in your own words or language. Get tailored guidance, visual item
          analysis, potential match discovery, and safe recovery steps — even without an account.
        </p>

        {messages.length > 0 && (
          <div className="mt-5 space-y-3" aria-live="polite">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-2xl p-4 text-sm ${
                  msg.role === 'user'
                    ? 'ml-auto max-w-[85%] bg-[#e8edf5] text-[#182638]'
                    : 'max-w-[95%] border border-[#bde2d7] bg-[#e9f2f0] text-[#182638]'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.content}</p>

                {msg.meta && (
                  <div className="mt-3 space-y-2.5 border-t border-[#cde3dc] pt-3 text-xs">
                    <div className="flex flex-wrap gap-2">
                      <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-[#075d52]">
                        Intent: {msg.meta.intent.replace(/_/g, ' ')}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-[#123a55]">
                        Urgency: {msg.meta.urgency}
                      </span>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[#516276]">
                        {msg.meta.source === 'gemini'
                          ? `Gemini (${msg.meta.detectedLanguage})`
                          : 'Deterministic guidance (set GEMINI_API_KEY for live Gemini)'}
                      </span>
                    </div>

                    {msg.meta.safetyAlerts.map((alert, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900"
                      >
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{alert}</span>
                      </div>
                    ))}

                    {msg.meta.visionAnalysis?.source === 'gemini' && (
                      <div className="rounded-lg bg-white/80 p-2.5 text-[#182638]">
                        <strong>Image analysis:</strong> {msg.meta.visionAnalysis.summary}
                        {msg.meta.visionAnalysis.distinctiveFeatures.length > 0 && (
                          <span>
                            {' '}
                            · Features: {msg.meta.visionAnalysis.distinctiveFeatures.join(', ')}
                          </span>
                        )}
                      </div>
                    )}

                    {msg.meta.followUpQuestions.length > 0 && (
                      <div>
                        <p className="font-semibold text-[#123a55]">Helpful follow-up details:</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {msg.meta.followUpQuestions.map((q, qi) => (
                            <button
                              key={qi}
                              type="button"
                              onClick={() => setSituationText((prev) => (prev ? `${prev} ` : '') + q + ' ')}
                              className="rounded-lg border border-[#bde2d7] bg-white px-2.5 py-1 text-left text-xs text-[#075d52] hover:bg-[#e5f3f0]"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {msg.meta.recommendedActions.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {msg.meta.recommendedActions.map((act, ai) => (
                          <button
                            key={ai}
                            type="button"
                            onClick={() => handleActionClick(act.actionType, msg.meta)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#08695e] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#07574e]"
                          >
                            <span>{act.label}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {error}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="mt-5 rounded-2xl border border-[#cad9e0] bg-white p-4 shadow-[0_8px_30px_rgba(18,45,70,0.06)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="situation-input" className="text-sm font-medium text-[#516276]">
              Describe your situation
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-[#516276]">
              <Globe className="h-3.5 w-3.5 text-[#08695e]" />
              <span>Language</span>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Preferred language"
                className="rounded-md border border-[#d6dfe7] bg-[#f7f8fa] px-2 py-1 text-xs text-[#182638]"
              >
                <option value="">Auto-detect</option>
                <option value="English">English</option>
                <option value="Hindi">Hindi (हिन्दी)</option>
                <option value="Telugu">Telugu (తెలుగు)</option>
                <option value="Tamil">Tamil (தமிழ்)</option>
                <option value="Spanish">Spanish</option>
              </select>
            </label>
          </div>

          <textarea
            id="situation-input"
            value={situationText}
            onChange={(e) => setSituationText(e.target.value)}
            rows={4}
            required
            placeholder="Examples: 'I lost my phone and cannot receive OTPs', 'Someone is demanding money to return my bag', or 'I found a wallet near the bus stop'..."
            className="mt-2 w-full resize-y rounded-lg border-0 bg-white p-2 text-[#182638] placeholder:text-[#94a3b8] focus:outline-none"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#eef2f6] pt-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#d6dfe7] bg-[#f7f8fa] px-3 py-1.5 text-xs font-medium text-[#243b50] hover:border-[#008675]">
              <ImagePlus className="h-4 w-4 text-[#08695e]" />
              <span>{selectedFile ? selectedFile.name : 'Attach optional photo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (!picked) {
                    setSelectedFile(null);
                    return;
                  }
                  void compressImageFile(picked).then(setSelectedFile);
                }}
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg bg-[#08695e] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#07574e] disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  <span>Get AI assistance</span>
                </>
              )}
            </button>
          </div>
        </form>

        <p className="mt-2 text-xs text-[#64748b]">
          {health?.geminiConfigured
            ? `Live Gemini assistant ready (${health.geminiModel}). Missing location or photos will never be treated as fraud.`
            : 'Running without GEMINI_API_KEY: deterministic fallback triage is active until a key is set in .env.'}
        </p>
      </section>

      <section className="mx-auto max-w-[960px]">
        <h2 className="text-lg font-bold text-[#123a55]">Or choose a starting point</h2>
        <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            onClick={() => onNavigate('lost')}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <Search className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">I lost something</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Start a recovery case as a guest</small>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('found')}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <PlusCircle className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">I found something</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Help return an item safely</small>
          </button>

          <button
            type="button"
            onClick={() => void sendPrompt('I think my item was stolen and I need safe next steps.')}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <ShieldAlert className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">Possible theft</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Get safe next steps &amp; guidance</small>
          </button>

          <button
            type="button"
            onClick={() =>
              void sendPrompt('I am helping someone else who lost their belongings and has no account.')
            }
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <Users className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">Help someone else</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Assisted reporting without login</small>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('cases')}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <Briefcase className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">Track a case</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Check progress and alerts</small>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('access')}
            className="flex min-h-[112px] flex-col items-start rounded-xl border border-[#e0e6ec] bg-white p-4 text-left transition-colors hover:border-[#008675]"
          >
            <KeyRound className="h-5 w-5 text-[#08766a]" />
            <strong className="mt-2.5 text-sm text-[#182638]">Can&apos;t access account?</strong>
            <small className="mt-0.5 text-xs text-[#536477]">Use recovery credentials without OTP</small>
          </button>
        </div>
      </section>

      <section className="mx-auto max-w-[960px] rounded-xl border border-[#e9dcb8] bg-[#fff9e9] px-4 py-3 text-xs text-[#624b16]">
        Immediate danger or active threat? Contact local emergency services right away. ReFind AI is a
        recovery coordination tool and is not an emergency dispatch or official police service.
      </section>
    </div>
  );
}
