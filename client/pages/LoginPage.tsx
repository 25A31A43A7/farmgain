import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, ShieldCheck, Sprout, UserCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';

export function LoginPage() {
  const { login } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const performLogin = async (mob: string, pwd: string) => {
    setError(null);
    setSubmitting(true);
    try {
      const user = await login(mob, pwd);
      if (user.role === 'ADMIN') navigate('/admin');
      else if (user.role === 'OPERATOR') navigate('/operator');
      else navigate('/farmer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(mobile, password);
  };

  return (
    <div className="mx-auto flex min-h-[82vh] max-w-4xl items-center justify-center px-4 py-12">
      <div className="grid w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl md:grid-cols-12">
        <div className="bg-emerald-800 p-8 text-white md:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-6">
              <Sprout className="h-7 w-7 text-emerald-300" />
              <span className="text-2xl font-extrabold">FarmGain</span>
            </div>
            <h1 className="text-2xl font-bold">{t.auth.loginTitle}</h1>
            <p className="mt-2 text-sm text-emerald-100/90">{t.auth.loginSubtitle}</p>
          </div>

          <div className="mt-8 space-y-3 rounded-xl border border-emerald-700 bg-emerald-900/60 p-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
              <KeyRound className="h-4 w-4" />
              <span>{t.auth.demoAccountsTitle}</span>
            </div>
            <p className="text-[11px] text-emerald-100/80">{t.auth.demoAccountsNote}</p>
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => performLogin('9876543210', 'farmer123')}
                className="flex w-full items-center justify-between rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold hover:bg-emerald-600 transition"
              >
                <span>{t.auth.demoFarmer} (Ramesh Naidu)</span>
                <span className="font-mono text-emerald-200">9876543210</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => performLogin('9876500001', 'operator123')}
                className="flex w-full items-center justify-between rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold hover:bg-emerald-600 transition"
              >
                <span>{t.auth.demoOperator} (Rajahmundry APMC)</span>
                <span className="font-mono text-emerald-200">9876500001</span>
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => performLogin('9876599999', 'admin123')}
                className="flex w-full items-center justify-between rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold hover:bg-emerald-600 transition"
              >
                <span>{t.auth.demoAdmin} (District Cell)</span>
                <span className="font-mono text-emerald-200">9876599999</span>
              </button>
            </div>
          </div>
        </div>

        <div className="p-8 md:col-span-7">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="flex items-center gap-2 text-emerald-700">
              <ShieldCheck className="h-5 w-5" />
              <span className="text-xs font-bold uppercase tracking-wider">
                HTTP-Only Cookie Session Auth
              </span>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {t.auth.mobileLabel}
              </label>
              <input
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder={t.auth.mobilePlaceholder}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {t.auth.passwordLabel}
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
            >
              <UserCheck className="h-4 w-4" />
              <span>{submitting ? t.common.loading : t.nav.login}</span>
            </button>

            <p className="text-center text-xs text-slate-600">
              {t.auth.noAccount}{' '}
              <Link to="/register" className="font-bold text-emerald-700 hover:underline">
                {t.nav.register}
              </Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
