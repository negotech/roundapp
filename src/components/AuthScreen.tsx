import React, { FormEvent, useState } from 'react';
import { Compass, ShieldCheck } from 'lucide-react';
import { postJson } from '../api';
import { Attendee } from '../types/plan';

interface AuthScreenProps {
  onAuthenticated: (user: Attendee) => void;
}

type AuthMode = 'login' | 'register' | 'forgot' | 'verify-pending' | 'verify-confirm' | 'reset';

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [link] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('verify')) return { kind: 'verify' as const, token: params.get('verify') || '' };
    if (params.has('reset')) return { kind: 'reset' as const, token: params.get('reset') || '' };
    return { kind: 'none' as const, token: '' };
  });
  const [mode, setMode] = useState<AuthMode>(link.kind === 'reset' ? 'reset' : link.kind === 'verify' ? 'verify-confirm' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'register') {
        const result = await postJson<{ message: string }>('/api/auth/register', { name, email, password });
        setNotice(result.message);
        setMode('verify-pending');
      } else if (mode === 'login') {
        const result = await postJson<{ user: Attendee }>('/api/auth/login', { email, password });
        onAuthenticated(result.user);
      } else if (mode === 'forgot') {
        const result = await postJson<{ message: string }>('/api/auth/forgot-password', { email });
        setNotice(result.message);
      } else if (mode === 'reset') {
        if (password !== passwordConfirmation) {
          setError('The passwords do not match.');
          return;
        }
        const result = await postJson<{ message: string }>('/api/auth/reset-password', {
          token: link.token,
          password
        });
        window.history.replaceState({}, '', window.location.pathname);
        setMode('login');
        setPassword('');
        setPasswordConfirmation('');
        setNotice(result.message);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to complete this request.');
    } finally {
      setBusy(false);
    }
  };

  const resendVerification = async () => {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await postJson<{ message: string }>('/api/auth/resend-verification', { email });
      setNotice(result.message);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to resend the verification link.');
    } finally {
      setBusy(false);
    }
  };

  const confirmVerification = async () => {
    setError('');
    setBusy(true);
    try {
      const result = await postJson<{ user: Attendee }>('/api/auth/verify-email', { token: link.token });
      window.history.replaceState({}, '', window.location.pathname);
      onAuthenticated(result.user);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to verify this email.');
      setMode('verify-pending');
    } finally {
      setBusy(false);
    }
  };

  const changeMode = (nextMode: AuthMode) => {
    setError('');
    setNotice('');
    setMode(nextMode);
  };

  const title = mode === 'register' ? 'Create your account'
    : mode === 'forgot' ? 'Reset your password'
      : mode === 'reset' ? 'Choose a new password'
        : mode === 'verify-pending' || mode === 'verify-confirm' ? 'Verify your email'
          : 'Welcome back';

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-10 bg-slate-50">
      <section aria-labelledby="auth-title" className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-8">
        <div className="flex items-center gap-2 mb-7">
          <span className="w-8 h-8 rounded-full border-2 border-orange-500 flex items-center justify-center" aria-hidden="true">
            <span className="w-3 h-3 rounded-full bg-orange-500" />
          </span>
          <span className="text-xl font-extrabold tracking-tight text-slate-900">round<span className="text-orange-500">up</span></span>
        </div>
        <div className="mb-6">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <ShieldCheck className="w-3.5 h-3.5" /> Private account sessions
          </span>
          <h1 id="auth-title" className="mt-4 text-2xl font-extrabold text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-600">Find your people and make plans around Nairobi.</p>
        </div>

        {mode !== 'verify-confirm' && mode !== 'verify-pending' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-sm font-medium text-slate-700 mb-1">Name</label>
                <input id="auth-name" required minLength={2} maxLength={60} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
              </div>
            )}
            {(mode === 'login' || mode === 'register' || mode === 'forgot') && (
              <div>
                <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                <input id="auth-email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
              </div>
            )}
            {(mode === 'login' || mode === 'register' || mode === 'reset') && (
              <div>
                <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700 mb-1">
                  {mode === 'reset' ? 'New password' : 'Password'}
                </label>
                <input id="auth-password" type="password" required minLength={mode === 'login' ? 1 : 12} maxLength={128} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
                {(mode === 'register' || mode === 'reset') && <p className="mt-1 text-xs text-slate-500">Use at least 12 characters.</p>}
              </div>
            )}
            {mode === 'reset' && (
              <div>
                <label htmlFor="auth-password-confirmation" className="block text-sm font-medium text-slate-700 mb-1">Confirm new password</label>
                <input id="auth-password-confirmation" type="password" required minLength={12} maxLength={128} autoComplete="new-password" value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
              </div>
            )}
            {error && <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800">{error}</p>}
            {notice && <p role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">{notice}</p>}
            <button type="submit" disabled={busy} className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-semibold text-sm">
              <Compass className="w-4 h-4" />
              {busy ? 'Please wait…'
                : mode === 'register' ? 'Create account'
                  : mode === 'forgot' ? 'Send reset link'
                    : mode === 'reset' ? 'Update password' : 'Sign in'}
            </button>
          </form>
        )}

        {mode === 'verify-confirm' && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">Confirm that you control this email address to activate your account.</p>
            {error && <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800">{error}</p>}
            <button type="button" disabled={busy} onClick={confirmVerification} className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-60 text-white font-semibold text-sm">
              {busy ? 'Please wait…' : 'Verify email address'}
            </button>
          </div>
        )}
        {mode === 'verify-pending' && (
          <div className="space-y-4">
            {error && <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-800">{error}</p>}
            {notice && <p role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800">{notice}</p>}
            <div>
              <label htmlFor="verification-email" className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input id="verification-email" type="email" required maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500" />
            </div>
            <button type="button" disabled={busy || !email} onClick={resendVerification} className="w-full py-3 rounded-xl border border-orange-300 text-orange-800 font-semibold text-sm disabled:opacity-60">
              {busy ? 'Please wait…' : 'Resend verification link'}
            </button>
          </div>
        )}

        {mode === 'login' && (
          <div className="mt-4 flex justify-center gap-4 text-sm">
            <button type="button" onClick={() => changeMode('forgot')} className="font-semibold text-orange-700 hover:underline">Forgot password?</button>
            <button type="button" onClick={() => changeMode('verify-pending')} className="font-semibold text-orange-700 hover:underline">Resend verification</button>
          </div>
        )}
        {mode === 'forgot' && (
          <p className="mt-5 text-center text-sm text-slate-600">
            Remembered it? <button type="button" onClick={() => changeMode('login')} className="font-semibold text-orange-700 hover:underline">Sign in</button>
          </p>
        )}
        {mode === 'verify-pending' && (
          <p className="mt-5 text-center text-sm text-slate-600">
            Already verified? <button type="button" onClick={() => changeMode('login')} className="font-semibold text-orange-700 hover:underline">Sign in</button>
          </p>
        )}
        {(mode === 'login' || mode === 'register') && (
          <p className="mt-5 text-center text-sm text-slate-600">
            {mode === 'login' ? 'New to RoundUp?' : 'Already have an account?'}{' '}
            <button type="button" onClick={() => changeMode(mode === 'login' ? 'register' : 'login')} className="font-semibold text-orange-700 hover:underline">
              {mode === 'login' ? 'Create account' : 'Sign in'}
            </button>
          </p>
        )}
        <p className="mt-5 text-xs leading-relaxed text-slate-500">
          Meet in public places. Share only the venue before mutual acceptance; exact check-in details stay private.
        </p>
      </section>
    </main>
  );
};
