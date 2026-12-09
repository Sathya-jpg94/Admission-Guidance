import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import { apiFetch } from '../services/api';
import type { AuthUser } from '../types/portal';

export function AuthModal() {
  const location = useLocation();
  const isInnerPortal = location.pathname !== '/';
  const { authModalOpen, closeAuthModal, authModalMode, setSession } = usePortal();
  const [mode, setMode] = useState<'login' | 'register'>(authModalMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(authModalMode);
    setError('');
  }, [authModalMode, authModalOpen]);

  if (!authModalOpen) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const endpoint = mode === 'register' ? '/auth/register' : '/auth/login';
      const payload =
        mode === 'register'
          ? { full_name: fullName.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const data = await apiFetch<{ token: string; user: AuthUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSession(data.token, data.user);
      setFullName('');
      setEmail('');
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className={`${isInnerPortal ? 'bg-[#071830]/60' : 'bg-[#071830]/55'} fixed inset-0 z-50 flex items-center justify-center p-4`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-lg border border-[#B57E42]/65 bg-[#DFC399] p-6 shadow-lg dark:border-[#B57E42]/40 dark:bg-[#101F30]">
        <div className="flex items-start justify-between gap-4 border-b border-[#B57E42]/65 pb-4 dark:border-[#B57E42]/40">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-semibold text-[#071830] dark:text-[#F4E7D3]">
              {mode === 'login' ? 'Sign in to ResearchPilot AI' : 'Create Student Account'}
            </h2>
            <p className="mt-1 text-sm text-[#273B56] dark:text-[#E9D4B5]">
              Save your profile, college shortlist, document checklist, and private chat history.
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close sign in dialog"
            className="rounded-md p-1.5 text-[#273B56] hover:bg-[#E9D4B5] hover:text-[#071830] dark:text-[#E9D4B5] dark:hover:bg-[#1B3252]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex gap-1 rounded-lg bg-[#F4E7D3] p-1 dark:bg-[#071830]">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(''); }}
            className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'login'
                ? 'bg-[#DFC399] text-[#071830] shadow-xs dark:bg-[#1B3252] dark:text-[#E9D4B5]'
                : 'text-[#273B56] hover:text-[#071830] dark:text-[#E9D4B5]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setError(''); }}
            className={`flex-1 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'register'
                ? 'bg-[#DFC399] text-[#071830] shadow-xs dark:bg-[#1B3252] dark:text-[#E9D4B5]'
                : 'text-[#273B56] hover:text-[#071830] dark:text-[#E9D4B5]'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-fullname" className="block text-sm font-medium text-[#071830] dark:text-[#F4E7D3]">
                Full Name
              </label>
              <input
                id="auth-fullname"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Ananya Reddy"
                className="mt-1.5 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm text-[#071830] focus:border-[#071830] focus:outline-none focus:ring-2 focus:ring-[#B57E42]/35 dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-[#F4E7D3]"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-sm font-medium text-[#071830] dark:text-[#F4E7D3]">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@example.com"
              className="mt-1.5 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm text-[#071830] focus:border-[#071830] focus:outline-none focus:ring-2 focus:ring-[#B57E42]/35 dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-[#F4E7D3]"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-sm font-medium text-[#071830] dark:text-[#F4E7D3]">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={8}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="mt-1.5 w-full rounded-md border border-[#B57E42]/65 bg-[#F4E7D3] px-3 py-2 text-sm text-[#071830] focus:border-[#071830] focus:outline-none focus:ring-2 focus:ring-[#B57E42]/35 dark:border-[#B57E42]/40 dark:bg-[#071830] dark:text-[#F4E7D3]"
            />
            {mode === 'register' && (
              <p className="mt-1 text-xs text-[#273B56] dark:text-[#E9D4B5]">
                Passwords are salted and hashed with scrypt on the server.
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#071830]/30 bg-[#F4E7D3] px-3 py-2 text-sm text-[#071830] dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-[#071830] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#101F30] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B57E42] disabled:opacity-60"
          >
            {submitting ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
