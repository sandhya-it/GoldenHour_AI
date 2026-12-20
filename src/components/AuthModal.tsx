import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import {
  formatFirebaseAuthError,
  registerWithEmail,
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
} from '../lib/firebase.ts';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

type AuthMode = 'signin' | 'signup' | 'reset';

export function AuthModal({ open, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!open) return null;

  const resetMessages = () => {
    setError(null);
    setInfo(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
        onClose();
      } else if (mode === 'signup') {
        if (password.length < 6) {
          setError('Password must be at least 6 characters long.');
          setBusy(false);
          return;
        }
        await registerWithEmail(email, password, displayName);
        onClose();
      } else {
        await sendPasswordReset(email);
        setInfo('Password reset link sent. Check your inbox (and spam folder).');
      }
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    resetMessages();
    setBusy(true);
    try {
      await signInWithGoogle();
      onClose();
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#111926] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <p className="text-xs font-medium text-[#14B8A6]">GoldenHour AI Access</p>
            <h2 id="auth-modal-title" className="mt-1 text-xl font-semibold text-white">
              {mode === 'signin'
                ? 'Sign in to Command Centre'
                : mode === 'signup'
                  ? 'Create Operator Account'
                  : 'Reset Password'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign-in dialog"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        {mode !== 'reset' && (
          <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-[#0B111B] p-1">
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setMode('signin');
              }}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                mode === 'signin' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                resetMessages();
                setMode('signup');
              }}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                mode === 'signup' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="mb-1 block text-xs text-slate-400">Full Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Dr. Priya Sundaram"
                autoComplete="name"
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#14B8A6] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs text-slate-400">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@hospital.org"
              autoComplete="email"
              className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#14B8A6] focus:outline-none"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs text-slate-400">Password</label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      setMode('reset');
                    }}
                    className="text-[11px] font-medium text-[#14B8A6] hover:text-teal-300 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#14B8A6] focus:outline-none"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-2.5 text-xs leading-relaxed text-red-200"
            >
              {error}
            </div>
          )}

          {info && (
            <div className="rounded-md border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-3 py-2.5 text-xs leading-relaxed text-teal-200">
              {info}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-[#DC2626] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
          >
            {busy
              ? 'Please wait…'
              : mode === 'signin'
                ? 'Sign In with Email'
                : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Reset Link'}
          </button>
        </form>

        {mode === 'reset' ? (
          <button
            type="button"
            onClick={() => {
              resetMessages();
              setMode('signin');
            }}
            className="mt-4 w-full text-center text-xs text-slate-400 hover:text-white cursor-pointer"
          >
            Back to Sign In
          </button>
        ) : (
          <>
            <div className="my-4 flex items-center gap-3 text-[11px] text-slate-500">
              <div className="h-px flex-1 bg-slate-800" />
              <span>or continue with</span>
              <div className="h-px flex-1 bg-slate-800" />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:border-slate-500 disabled:opacity-60 cursor-pointer"
            >
              Continue with Google
            </button>
          </>
        )}

        <p className="mt-4 text-center text-[11px] text-slate-500">
          Switch between Control Room, Ambulance, and Hospital roles anytime after signing in.
        </p>
      </div>
    </div>
  );
}
