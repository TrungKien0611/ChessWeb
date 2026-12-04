import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { defaultPieces } from 'react-chessboard';
import { getErrorMessage } from '../../api/client';
import { useAuth } from '../../hooks/useAuth';

type Mode = 'login' | 'register';

const inputCls =
  'h-12 w-full rounded-lg border border-stone-300 bg-white px-4 text-[15px] text-stone-900 outline-none placeholder:text-stone-400 focus:border-moss focus:ring-1 focus:ring-moss';

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold text-stone-900">
        {label}
      </label>
      {children}
    </div>
  );
}

const EyeIcon = ({ off }: { off: boolean }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {off ? (
      <>
        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
        <path d="M1 1l22 22" />
      </>
    ) : (
      <>
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </>
    )}
  </svg>
);

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

export function AuthCard({ mode }: { mode: Mode }) {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isLogin = mode === 'login';

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (isLogin) await login(email, password);
      else await register(username, email, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-paper p-8 shadow-sm sm:p-10">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-moss">
        <div className="h-7 w-7">{defaultPieces.wN()}</div>
      </div>
      <p className="mt-3 text-center text-[13px] font-semibold uppercase tracking-[0.28em] text-moss">ROOK</p>
      <h1 className="mt-4 text-center font-serif text-4xl font-medium tracking-tight text-stone-900 sm:text-[2.45rem] sm:leading-[1.15]">
        Every Move Matters.
      </h1>
      <p className="mt-2 text-center text-sm text-stone-700">Master your position.</p>

      <nav className="mt-7 flex border-b border-stone-200">
        {(['login', 'register'] as const).map((m) => (
          <Link
            key={m}
            to={`/${m}`}
            replace
            className={`-mb-px flex-1 border-b-2 py-3 text-center text-sm font-semibold uppercase tracking-[0.18em] ${
              mode === m ? 'border-stone-900 text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-700'
            }`}
          >
            {m}
          </Link>
        ))}
      </nav>

      <form onSubmit={onSubmit} className="mt-6 space-y-5">
        {!isLogin && (
          <Field id="username" label="Username">
            <input id="username" className={inputCls} placeholder="your_username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          </Field>
        )}
        <Field id="email" label="Email address">
          <input
            id="email"
            type={isLogin ? 'text' : 'email'}
            className={inputCls}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete={isLogin ? 'username' : 'email'}
            required
          />
        </Field>
        <Field id="password" label="Password">
          <div className="relative">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              className={`${inputCls} pr-12`}
              placeholder={isLogin ? 'Enter your password' : 'Create a password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-stone-500 hover:text-stone-800"
            >
              <EyeIcon off={showPassword} />
            </button>
          </div>
        </Field>

        {isLogin && (
          <div className="flex items-center justify-between text-sm">
            <label className="flex cursor-pointer items-center gap-2 text-stone-900">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 rounded border-stone-300 accent-moss" />
              Remember me
            </label>
            <button type="button" className="font-semibold text-stone-900 hover:underline">
              Forgot password?
            </button>
          </div>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button type="submit" disabled={busy} className="h-12 w-full rounded-lg bg-moss font-semibold text-white transition hover:bg-moss/90 disabled:cursor-not-allowed disabled:opacity-60">
          {busy ? 'Please wait...' : isLogin ? 'Sign In' : 'Create Account'}
        </button>
      </form>

      <div className="my-6 flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.15em] text-stone-500">
        <span className="h-px flex-1 bg-stone-200" />
        Or continue with
        <span className="h-px flex-1 bg-stone-200" />
      </div>

      <button type="button" className="flex h-12 w-full items-center justify-center gap-3 rounded-lg border border-stone-300 bg-white font-semibold text-stone-900 hover:bg-stone-50">
        <GoogleIcon />
        Continue with Google
      </button>

      <p className="mt-6 text-center text-sm text-stone-700">
        {isLogin ? "Don't have an account? " : 'Already have an account? '}
        <Link to={isLogin ? '/register' : '/login'} replace className="font-semibold text-stone-900 hover:underline">
          {isLogin ? 'Create one.' : 'Sign in.'}
        </Link>
      </p>
    </div>
  );
}