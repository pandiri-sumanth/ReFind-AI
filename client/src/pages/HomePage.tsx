import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Globe,
  ImagePlus,
  KeyRound,
  Loader2,
  PlusCircle,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { HealthResponse } from '@shared/types';
import type { NavPage } from '../components/AppShell';
import { api, type AssistantResponse } from '../lib/api';
import { compressImageFile } from '../lib/imageCompress';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  imagePreviewUrl?: string;
  meta?: AssistantResponse;
}

interface HomePageProps {
  onNavigate: (page: NavPage) => void;
  onStartReportWithDraft: (type: 'lost' | 'found', draftText: string, file?: File | null) => void;
  health: HealthResponse | null;
}

const SUGGESTED_SITUATIONS = [
  'I lost my phone and cannot receive OTPs.',
  'I found someone’s wallet on the bus.',
  'Someone is demanding money to return my bag.',
  'I lost multiple items and do not remember exact times.',
];

export function HomePage({ onNavigate, onStartReportWithDraft, health }: HomePageProps) {
  const [situationText, setSituationText] = useState('');
  const [language, setLanguage] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const sendPrompt = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    setError(null);
    setLoading(true);
    const historyForApi = messages.map((m) => ({ role: m.role, content: m.content }));

    let msgPreview: string | undefined;
    if (selectedFile) {
      msgPreview = URL.createObjectURL(selectedFile);
    }

    setMessages((prev) => [
      ...prev,
      { role: 'user', content: trimmed, imagePreviewUrl: msgPreview },
    ]);
    setSituationText('');

    const fileForTurn = selectedFile;
    setSelectedFile(null);

    try {
      const res = await api.assistantChat({
        message: trimmed,
        language: language || undefined,
        history: historyForApi,
        image: fileForTurn,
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

  const handleReset = () => {
    setMessages([]);
    setError(null);
    setSituationText('');
    setSelectedFile(null);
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
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <section className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold tracking-[1.6px] text-[#08766a] uppercase">
              Universal Recovery Assistant
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#123a55] sm:text-4xl">
              Describe your situation. Get safe next steps.
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[#516276]">
              Write freely in your own words — no account required. Missing a photo, exact location,
              or exact time is never treated as suspicious.
            </p>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#d6dfe7] bg-white px-3 py-1.5 text-xs font-medium text-[#243b50] hover:border-[#008675]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>New conversation</span>
            </button>
          )}
        </div>

        {messages.length > 0 && (
          <div className="space-y-3" aria-live="polite">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-2xl p-4 text-sm shadow-[0_1px_2px_rgba(18,45,70,0.04)] ${
                  msg.role === 'user'
                    ? 'ml-auto max-w-[88%] bg-[#e8edf5] text-[#182638]'
                    : 'max-w-[96%] border border-[#cde3dc] bg-white text-[#182638]'
                }`}
              >
                {msg.imagePreviewUrl && (
                  <img
                    src={msg.imagePreviewUrl}
                    alt="Attached item"
                    className="mb-2.5 max-h-40 rounded-lg border border-[#d6dfe7] object-cover"
                  />
                )}
                <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>

                {msg.meta && (
                  <div className="mt-3.5 space-y-3 border-t border-[#eef2f6] pt-3 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-[#e5f3f0] px-2.5 py-0.5 font-semibold text-[#075d52]">
                        Intent: {msg.meta.intent.replace(/_/g, ' ')}
                      </span>
                      <span className="rounded-full bg-[#edf1f5] px-2.5 py-0.5 font-semibold text-[#123a55]">
                        Urgency: {msg.meta.urgency}
                      </span>
                      <span className="rounded-full bg-[#f7f8fa] px-2.5 py-0.5 text-[#516276]">
                        {msg.meta.source === 'gemini'
                          ? `Gemini · ${msg.meta.detectedLanguage}`
                          : 'Deterministic fallback'}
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
                      <div className="rounded-lg border border-[#d6dfe7] bg-[#f7f8fa] p-2.5 text-[#182638]">
                        <strong>Image analysis:</strong> {msg.meta.visionAnalysis.summary}
                        {msg.meta.visionAnalysis.distinctiveFeatures.length > 0 && (
                          <span>
                            {' '}
                            · Features: {msg.meta.visionAnalysis.distinctiveFeatures.join(', ')}
                          </span>
                        )}
                      </div>
                    )}

                    {(msg.meta.knownInformation.length > 0 ||
                      msg.meta.missingInformation.length > 0) && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {msg.meta.knownInformation.length > 0 && (
                          <div className="rounded-lg bg-[#f7f8fa] p-2.5">
                            <div className="font-semibold text-[#123a55]">What we have</div>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#516276]">
                              {msg.meta.knownInformation.slice(0, 3).map((item, k) => (
                                <li key={k}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {msg.meta.missingInformation.length > 0 && (
                          <div className="rounded-lg bg-[#f7f8fa] p-2.5">
                            <div className="font-semibold text-[#123a55]">Helpful if known</div>
                            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[#516276]">
                              {msg.meta.missingInformation.slice(0, 3).map((item, k) => (
                                <li key={k}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}

                    {msg.meta.followUpQuestions.length > 0 && (
                      <div>
                        <p className="font-semibold text-[#123a55]">Follow-up questions (click to reply):</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {msg.meta.followUpQuestions.map((q, qi) => (
                            <button
                              key={qi}
                              type="button"
                              onClick={() =>
                                setSituationText((prev) => (prev ? `${prev} ` : '') + q + ' ')
                              }
                              className="rounded-lg border border-[#bde2d7] bg-[#f7fbfa] px-2.5 py-1.5 text-left text-xs text-[#075d52] hover:bg-[#e5f3f0]"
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
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#08695e] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#07574e]"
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
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
          >
            {error}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#cad9e0] bg-white p-4 shadow-[0_6px_24px_rgba(18,45,70,0.06)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="situation-input" className="text-sm font-semibold text-[#123a55]">
              What happened?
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
            placeholder="Describe what you lost, found, or need help with..."
            className="mt-2 w-full resize-y rounded-lg border border-[#e3e8ee] bg-[#fafbfc] p-3 text-sm text-[#182638] placeholder:text-[#94a3b8] focus:border-[#008675] focus:bg-white focus:outline-none"
          />

          {previewUrl && (
            <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-[#e3e8ee] bg-[#f7f8fa] p-2">
              <img
                src={previewUrl}
                alt="Selected item preview"
                className="h-12 w-12 rounded-lg object-cover"
              />
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-[#182638]">
                {selectedFile?.name}
              </span>
              <button
                type="button"
                onClick={() => setSelectedFile(null)}
                aria-label="Remove attached photo"
                className="rounded-md p-1.5 text-[#516276] hover:bg-white hover:text-red-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg border border-[#d6dfe7] bg-[#f7f8fa] px-3 py-1.5 text-xs font-medium text-[#243b50] hover:border-[#008675]">
              <ImagePlus className="h-4 w-4 text-[#08695e]" />
              <span>Attach photo</span>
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
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#08695e] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#07574e] disabled:opacity-60"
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

        {messages.length === 0 && (
          <div>
            <p className="text-xs font-semibold text-[#516276]">Try a real-world situation:</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {SUGGESTED_SITUATIONS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendPrompt(prompt)}
                  className="rounded-full border border-[#d6dfe7] bg-white px-3 py-1.5 text-xs font-medium text-[#243b50] transition-colors hover:border-[#008675] hover:bg-[#f2faf8]"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="text-xs text-[#64748b]">
          {health?.geminiConfigured
            ? `Connected to ${health.geminiModel} · Private ownership details are never shown to other users.`
            : 'Deterministic fallback active until GEMINI_API_KEY is configured.'}
        </p>
      </section>

      <aside className="space-y-4">
        <div className="rounded-2xl border border-[#e0e6ec] bg-white p-4 shadow-[0_1px_3px_rgba(18,45,70,0.04)]">
          <h2 className="text-sm font-bold text-[#123a55]">Quick actions</h2>
          <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-1">
            <button
              type="button"
              onClick={() => onNavigate('lost')}
              className="flex min-h-[48px] items-center gap-3 rounded-xl border border-[#e3e8ee] bg-[#fafbfc] px-3 py-2.5 text-left transition-colors hover:border-[#008675] hover:bg-white"
            >
              <Search className="h-4 w-4 shrink-0 text-[#08766a]" />
              <div>
                <div className="text-xs font-bold text-[#182638]">Report lost item</div>
                <div className="text-[11px] text-[#64748b]">Guest mode supported</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('found')}
              className="flex min-h-[48px] items-center gap-3 rounded-xl border border-[#e3e8ee] bg-[#fafbfc] px-3 py-2.5 text-left transition-colors hover:border-[#008675] hover:bg-white"
            >
              <PlusCircle className="h-4 w-4 shrink-0 text-[#08766a]" />
              <div>
                <div className="text-xs font-bold text-[#182638]">Report found item</div>
                <div className="text-[11px] text-[#64748b]">Help return safely</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                void sendPrompt('I think my item was stolen and I need safe next steps.')
              }
              className="flex min-h-[48px] items-center gap-3 rounded-xl border border-[#e3e8ee] bg-[#fafbfc] px-3 py-2.5 text-left transition-colors hover:border-[#008675] hover:bg-white"
            >
              <ShieldAlert className="h-4 w-4 shrink-0 text-[#08766a]" />
              <div>
                <div className="text-xs font-bold text-[#182638]">Possible theft</div>
                <div className="text-[11px] text-[#64748b]">Safety &amp; complaint draft</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                void sendPrompt(
                  'I am helping someone else who lost their belongings and has no account.',
                )
              }
              className="flex min-h-[48px] items-center gap-3 rounded-xl border border-[#e3e8ee] bg-[#fafbfc] px-3 py-2.5 text-left transition-colors hover:border-[#008675] hover:bg-white"
            >
              <Users className="h-4 w-4 shrink-0 text-[#08766a]" />
              <div>
                <div className="text-xs font-bold text-[#182638]">Help someone else</div>
                <div className="text-[11px] text-[#64748b]">Assisted reporting</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('cases')}
              className="flex min-h-[48px] items-center gap-3 rounded-xl border border-[#e3e8ee] bg-[#fafbfc] px-3 py-2.5 text-left transition-colors hover:border-[#008675] hover:bg-white"
            >
              <Briefcase className="h-4 w-4 shrink-0 text-[#08766a]" />
              <div>
                <div className="text-xs font-bold text-[#182638]">Track my cases</div>
                <div className="text-[11px] text-[#64748b]">Status &amp; alerts</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('access')}
              className="flex min-h-[48px] items-center gap-3 rounded-xl border border-[#e3e8ee] bg-[#fafbfc] px-3 py-2.5 text-left transition-colors hover:border-[#008675] hover:bg-white"
            >
              <KeyRound className="h-4 w-4 shrink-0 text-[#08766a]" />
              <div>
                <div className="text-xs font-bold text-[#182638]">Can&apos;t receive OTP?</div>
                <div className="text-[11px] text-[#64748b]">Recovery credentials</div>
              </div>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-[#e9dcb8] bg-[#fff9e9] p-4 text-xs leading-relaxed text-[#624b16]">
          <strong className="block font-bold">Safety &amp; privacy</strong>
          Immediate danger? Contact local emergency services. Never pay money to strangers to
          retrieve lost items. ReFind AI never collects government IDs or biometrics.
        </div>
      </aside>
    </div>
  );
}
