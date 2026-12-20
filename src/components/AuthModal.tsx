import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { loginLocalUser, registerLocalUser } from '../lib/local-store.ts';
import type { UserProfile, UserRole } from '../shared/types.ts';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

type AuthMode = 'signin' | 'signup';

export function AuthModal({ open, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('signup');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('control_room');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const resetMessages = () => {
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      const user =
        mode === 'signin'
          ? await loginLocalUser({ email, password })
          : await registerLocalUser({ displayName, email, password, role });
      onAuthenticated(user);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in. Please check your details and try again.',
      );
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
              {mode === 'signin' ? 'Sign in to Command Centre' : 'Create Operator Account'}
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'signup' && (
            <>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g., Dr. Priya Sundaram"
                  autoComplete="name"
                  className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#14B8A6] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Initial Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white focus:border-[#14B8A6] focus:outline-none"
                >
                  <option value="control_room">Emergency Control Room</option>
                  <option value="ambulance">Ambulance Operator</option>
                  <option value="hospital">Hospital Administrator</option>
                </select>
              </div>
            </>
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

          <div>
            <label className="mb-1 block text-xs text-slate-400">Password</label>
            <input
              type="password"
              required
              minLength={mode === 'signup' ? 6 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'Minimum 6 characters' : 'Enter password'}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              className="w-full rounded-md border border-slate-700 bg-[#0B111B] px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-[#14B8A6] focus:outline-none"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#DC2626]/40 bg-[#DC2626]/10 px-3 py-2.5 text-xs leading-relaxed text-red-200"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-md bg-[#DC2626] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#B91C1C] disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <p className="mt-4 text-center text-[11px] text-slate-500">
          Saved locally in this browser — no external database or setup required. Switch roles anytime inside.
        </p>
      </div>
    </div>
  );
}
