import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, ShieldCheck } from 'lucide-react';
import type { PublicSessionView } from '@shared/types';
import { api } from '../lib/api';

interface AccessPageProps {
  session: PublicSessionView | null;
  onSessionUpdated: (session: PublicSessionView) => void;
  onContinueAsGuest: () => void;
}

export function AccessPage({ session, onSessionUpdated, onContinueAsGuest }: AccessPageProps) {
  const [setupHandle, setSetupHandle] = useState(session?.recoveryHandle || '');
  const [setupPassphrase, setSetupPassphrase] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [setupStatus, setSetupStatus] = useState<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);

  const [recoverHandle, setRecoverHandle] = useState('');
  const [recoverPassphrase, setRecoverPassphrase] = useState('');
  const [recoverStatus, setRecoverStatus] = useState<string | null>(null);
  const [recoverError, setRecoverError] = useState<string | null>(null);

  const handleSaveCredential = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    setSetupStatus(null);
    try {
      const res = await api.setRecoveryCredential({
        recoveryHandle: setupHandle,
        recoveryPassphrase: setupPassphrase,
        ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
      });
      onSessionUpdated(res.session);
      setSetupPassphrase('');
      setSetupStatus(res.message);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Unable to save recovery credential.');
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverError(null);
    setRecoverStatus(null);
    try {
      const res = await api.recoverSession({
        recoveryHandle: recoverHandle,
        recoveryPassphrase: recoverPassphrase,
      });
      onSessionUpdated(res.session);
      setRecoverPassphrase('');
      setRecoverStatus(res.message);
    } catch (err) {
      setRecoverError(err instanceof Error ? err.message : 'Unable to recover session.');
    }
  };

  return (
    <div className="mx-auto max-w-[900px] space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#123a55] sm:text-3xl">
          Access without your lost device
        </h1>
        <p className="mt-1 text-sm text-[#516276]">
          Lost your primary phone and cannot receive SMS OTPs? Report immediately in Guest Mode, or
          bind your cases to a recovery handle and passphrase so you can resume from any device.
        </p>
      </div>

      <section className="rounded-2xl border border-[#e0e6ec] bg-white p-6 shadow-[0_1px_3px_rgba(18,45,70,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#123a55]">
              <ShieldCheck className="h-5 w-5 text-[#08695e]" />
              <span>Current session</span>
            </h2>
            <p className="mt-1 text-sm text-[#516276]">
              Mode: <strong>{session?.mode || 'guest'}</strong> · Name:{' '}
              <strong>{session?.displayName || 'Guest User'}</strong>
              {session?.recoveryHandle ? ` · Recovery handle: ${session.recoveryHandle}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onContinueAsGuest}
            className="min-h-[40px] rounded-lg bg-[#08695e] px-4 py-2 text-sm font-bold text-white hover:bg-[#07574e]"
          >
            Continue to report as guest
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <form
          onSubmit={handleSaveCredential}
          className="space-y-4 rounded-2xl border border-[#e0e6ec] bg-white p-6 shadow-[0_1px_3px_rgba(18,45,70,0.04)]"
        >
          <h2 className="flex items-center gap-2 text-base font-bold text-[#123a55]">
            <KeyRound className="h-4 w-4 text-[#08695e]" />
            <span>Save recovery credential</span>
          </h2>
          <p className="text-xs text-[#64748b]">
            Bind your current guest cases to a memorable handle &amp; passphrase (hashed with{' '}
            <code>scrypt</code>) so you can access them later without SMS OTPs.
          </p>

          {setupError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{setupError}</span>
            </div>
          )}
          {setupStatus && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{setupStatus}</span>
            </div>
          )}

          <div>
            <label htmlFor="setup-handle" className="block text-xs font-medium text-[#182638]">
              Recovery handle (e.g. name or alias)
            </label>
            <input
              id="setup-handle"
              required
              minLength={3}
              value={setupHandle}
              onChange={(e) => setSetupHandle(e.target.value)}
              placeholder="e.g. arjun.recovery"
              className="mt-1 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="setup-name" className="block text-xs font-medium text-[#182638]">
              Display name (optional)
            </label>
            <input
              id="setup-name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Arjun"
              className="mt-1 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="setup-pass" className="block text-xs font-medium text-[#182638]">
              Recovery passphrase (min 8 chars)
            </label>
            <input
              id="setup-pass"
              type="password"
              required
              minLength={8}
              value={setupPassphrase}
              onChange={(e) => setSetupPassphrase(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            className="min-h-[40px] w-full rounded-lg bg-[#08695e] px-4 py-2 text-sm font-bold text-white hover:bg-[#07574e]"
          >
            Save credential for this session
          </button>
        </form>

        <form
          onSubmit={handleRecover}
          className="space-y-4 rounded-2xl border border-[#e0e6ec] bg-white p-6 shadow-[0_1px_3px_rgba(18,45,70,0.04)]"
        >
          <h2 className="text-base font-bold text-[#123a55]">Restore existing session</h2>
          <p className="text-xs text-[#64748b]">
            Using a borrowed phone or another browser? Enter your recovery handle and passphrase to
            load your existing cases.
          </p>

          {recoverError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{recoverError}</span>
            </div>
          )}
          {recoverStatus && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{recoverStatus}</span>
            </div>
          )}

          <div>
            <label htmlFor="recover-handle" className="block text-xs font-medium text-[#182638]">
              Recovery handle
            </label>
            <input
              id="recover-handle"
              required
              value={recoverHandle}
              onChange={(e) => setRecoverHandle(e.target.value)}
              placeholder="e.g. arjun.recovery"
              className="mt-1 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="recover-pass" className="block text-xs font-medium text-[#182638]">
              Recovery passphrase
            </label>
            <input
              id="recover-pass"
              type="password"
              required
              minLength={8}
              value={recoverPassphrase}
              onChange={(e) => setRecoverPassphrase(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#ccd7df] px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            className="min-h-[40px] w-full rounded-lg border border-[#08695e] bg-white px-4 py-2 text-sm font-bold text-[#08695e] hover:bg-[#e5f3f0]"
          >
            Restore my cases
          </button>
        </form>
      </div>

      <section className="rounded-xl border border-[#e3e8ee] bg-[#f7f8fa] p-4 text-xs text-[#516276]">
        <strong>Limitations &amp; privacy:</strong> Recovery credentials restore your ReFind AI
        session only — if you forget both your handle and passphrase, a new guest session cannot
        automatically reclaim old cases. ReFind AI never collects government IDs or biometric data.
      </section>
    </div>
  );
}
