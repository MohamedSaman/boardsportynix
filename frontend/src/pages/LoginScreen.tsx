import { useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, Mail, ShieldCheck, ArrowRight, Eye, Shield } from 'lucide-react';
import { SportynixLogo } from '../components/StatusPill';
import { api, BOARD_TOKEN_KEY } from '../api/client';
import type { BoardUser } from '../types';

const QUICK_ACCOUNTS = [
  {
    label: 'President (Full Power)',
    email: 'president@sportynix.lk',
    badge: 'Super Admin • All Edit Access',
    color: 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
  },
  {
    label: 'Secretary (Board Ops)',
    email: 'secretary@sportynix.lk',
    badge: 'Edit Teams, Players & Links',
    color: 'border-sky-200 bg-sky-50/70 text-sky-800'
  },
  {
    label: 'Treasurer',
    email: 'treasurer@sportynix.lk',
    badge: 'Tournaments & Enquiries',
    color: 'border-amber-200 bg-amber-50/70 text-amber-800'
  },
  {
    label: 'Tester (Read-Only)',
    email: 'tester@sportynix.lk',
    badge: 'View Only • No Edit Option',
    color: 'border-rose-200 bg-rose-50/70 text-rose-800'
  }
];

export function LoginScreen({ onLoggedIn }: { onLoggedIn: (user: BoardUser) => void }) {
  const [email, setEmail] = useState('president@sportynix.lk');
  const [password, setPassword] = useState('Sportynix@2026');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const performLogin = async (loginEmail: string, loginPassword: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await api.login({ email: loginEmail, password: loginPassword });
      window.localStorage.setItem(BOARD_TOKEN_KEY, res.token);
      onLoggedIn(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-md bg-white rounded-[28px] shadow-2xl border border-slate-200/80 overflow-hidden"
      >
        <div className="bg-mapDark text-white p-6 space-y-2">
          <div className="flex items-center gap-3">
            <SportynixLogo className="w-10 h-10" />
            <div>
              <h1 className="font-extrabold text-xl tracking-tight">
                Sporty<span className="text-brand-400">nix</span> Vavuniya Board
              </h1>
              <p className="text-xs text-slate-400">Sign in with your Board role & permissions</p>
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            performLogin(email, password);
          }}
          className="p-6 space-y-4 text-xs"
        >
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-bold">{error}</div>
          )}

          <div>
            <label className="font-bold text-slate-700 block mb-1">Board Email</label>
            <div className="flex items-center gap-2 h-11 px-3.5 rounded-xl border border-slate-200 focus-within:border-brand-500">
              <Mail className="w-4 h-4 text-slate-400" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full font-semibold text-slate-800 focus:outline-none"
                placeholder="president@sportynix.lk"
              />
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Password</label>
            <div className="flex items-center gap-2 h-11 px-3.5 rounded-xl border border-slate-200 focus-within:border-brand-500">
              <Lock className="w-4 h-4 text-slate-400" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full font-semibold text-slate-800 focus:outline-none"
                placeholder="••••••••"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-full bg-brand-500 hover:bg-brand-600 disabled:opacity-60 text-white font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors"
          >
            <span>{loading ? 'Signing in...' : 'Sign In to Board Portal'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-brand-500" />
              <span>Quick Switch / Test Board Roles</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {QUICK_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword('Sportynix@2026');
                    performLogin(acc.email, 'Sportynix@2026');
                  }}
                  className={`p-2.5 rounded-2xl border text-left transition-transform hover:scale-[1.01] ${acc.color}`}
                >
                  <div className="font-extrabold text-[11px] flex items-center gap-1">
                    {acc.email.includes('tester') ? (
                      <Eye className="w-3 h-3 shrink-0" />
                    ) : (
                      <Shield className="w-3 h-3 shrink-0" />
                    )}
                    <span className="truncate">{acc.label}</span>
                  </div>
                  <div className="text-[10px] opacity-80 mt-0.5 truncate">{acc.badge}</div>
                </button>
              ))}
            </div>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
