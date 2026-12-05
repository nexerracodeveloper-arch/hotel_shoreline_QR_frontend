'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Lock,
  Mail,
  ArrowRight,
  Loader2,
  ShieldCheck,
  Eye,
  EyeOff,
  BookmarkCheck,
  X,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, getAuthToken, setAuthToken } from '@/lib/api';

interface SavedCredential {
  email: string;
  password: string;
  name?: string;
  role?: string;
  savedAt: string;
}

const SAVED_CREDS_KEY = 'hotel_saved_staff_logins';

function loadSavedCredentials(): SavedCredential[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAVED_CREDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((c) => c?.email && c?.password) : [];
  } catch {
    return [];
  }
}

function persistSavedCredential(entry: SavedCredential) {
  if (typeof window === 'undefined') return;
  try {
    const existing = loadSavedCredentials().filter(
      (c) => c.email.toLowerCase() !== entry.email.toLowerCase()
    );
    const updated = [entry, ...existing].slice(0, 5);
    localStorage.setItem(SAVED_CREDS_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
}

function removeSavedCredential(email: string) {
  if (typeof window === 'undefined') return;
  try {
    const remaining = loadSavedCredentials().filter(
      (c) => c.email.toLowerCase() !== email.toLowerCase()
    );
    localStorage.setItem(SAVED_CREDS_KEY, JSON.stringify(remaining));
  } catch {
    // ignore storage errors
  }
}

export function StaffLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberPassword, setRememberPassword] = useState(true);
  const [savedAccounts, setSavedAccounts] = useState<SavedCredential[]>([]);
  const [loading, setLoading] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    const saved = loadSavedCredentials();
    setSavedAccounts(saved);
    if (saved.length > 0) {
      setEmail(saved[0].email);
      setPassword(saved[0].password);
      setRememberPassword(true);
    }

    const token = getAuthToken();
    if (token && token !== 'demo-admin-token') {
      api.auth
        .getMe()
        .then((res) => {
          if (res.success && res.user) {
            if (res.user.role === 'KITCHEN_STAFF' || res.user.email?.toLowerCase().includes('order')) {
              router.replace('/admin/order-desk');
            } else {
              router.replace('/admin');
            }
          } else {
            setCheckingAuth(false);
          }
        })
        .catch(() => {
          setCheckingAuth(false);
        });
    } else {
      setCheckingAuth(false);
      // Pre-warm backend server while staff enters credentials
      const base = (
        process.env.NEXT_PUBLIC_API_URL || 'https://hotel-shoreline-qr-backend.onrender.com'
      ).replace(/\/api(\/v1)?\/?$/, '');
      fetch(`${base}/health`, { mode: 'cors' }).catch(() => {});
    }
  }, [router]);

  const handleApplySaved = (cred: SavedCredential) => {
    setEmail(cred.email);
    setPassword(cred.password);
    setRememberPassword(true);
  };

  const handleForgetSaved = (targetEmail: string, e: React.MouseEvent) => {
    e.stopPropagation();
    removeSavedCredential(targetEmail);
    const updated = loadSavedCredentials();
    setSavedAccounts(updated);
    if (email.toLowerCase() === targetEmail.toLowerCase()) {
      setEmail('');
      setPassword('');
    }
    toast.info(`Removed saved login for ${targetEmail}`);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      toast.error('Please enter email and password');
      return;
    }

    try {
      setLoading(true);
      const res = await api.auth.login({ email: trimmedEmail, password });
      if (res.success && res.token) {
        setAuthToken(res.token);
        if (typeof window !== 'undefined') {
          try {
            sessionStorage.setItem(
              'hotel_admin_user',
              JSON.stringify({ token: res.token, user: res.user })
            );
          } catch {
            // ignore
          }
        }

        if (rememberPassword) {
          persistSavedCredential({
            email: trimmedEmail,
            password,
            name: res.user?.name,
            role: res.user?.role,
            savedAt: new Date().toISOString(),
          });
        } else {
          removeSavedCredential(trimmedEmail);
        }

        toast.success(`Welcome back, ${res.user.name}!`);
        if (
          res.user.role === 'KITCHEN_STAFF' ||
          res.user.email?.toLowerCase().includes('order')
        ) {
          router.push('/admin/order-desk');
        } else {
          router.push('/admin');
        }
      } else {
        toast.error(res.error || 'Authentication failed. Please check credentials.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-slate-100">
        <Loader2 className="w-8 h-8 text-amber-400 animate-spin mb-3" />
        <p className="text-xs text-slate-500">Checking authorization...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-slate-950 to-slate-950 flex flex-col justify-center py-12 sm:px-6 lg:px-8 text-slate-100 selection:bg-amber-100 selection:text-amber-900">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center px-4">
        <div className="inline-block p-1 bg-gradient-to-br from-[#dfba73] via-[#b88e44] to-[#8c6527] rounded-3xl mb-4 shadow-2xl shadow-black/60">
          <img
            src="/logo.png"
            alt="Hotel Shoreline Vista"
            className="h-24 sm:h-28 w-auto object-contain rounded-2xl mx-auto"
          />
        </div>
        <h1 className="text-xl sm:text-2xl font-cinzel font-bold text-white tracking-wider uppercase">
          Hotel Operations Portal
        </h1>
        <p className="mt-1.5 text-xs text-amber-400 font-semibold tracking-wide">
          Waves Multicuisine & Bar • Authorized Staff Access
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="bg-slate-900/90 border border-slate-800 p-6 sm:p-8 rounded-3xl shadow-2xl backdrop-blur-sm space-y-5">
          {/* Saved Staff Logins on this device */}
          {savedAccounts.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center space-x-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                <BookmarkCheck className="w-3.5 h-3.5" />
                <span>Saved Logins on This Device</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {savedAccounts.map((cred) => {
                  const isSelected = email.toLowerCase() === cred.email.toLowerCase();
                  return (
                    <div
                      key={cred.email}
                      onClick={() => handleApplySaved(cred)}
                      className={`group flex items-center space-x-2 px-3 py-1.5 rounded-xl border text-xs cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                          : 'bg-slate-950/80 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <div className="text-left leading-tight">
                        <div className="font-bold text-[11px]">{cred.name || cred.email}</div>
                        <div className="text-[10px] text-slate-400">{cred.email}</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleForgetSaved(cred.email, e)}
                        className="p-0.5 text-slate-500 hover:text-red-400 rounded cursor-pointer"
                        title={`Remove saved password for ${cred.email}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} autoComplete="on" className="space-y-4">
            <div>
              <label htmlFor="staff-email" className="text-xs font-semibold text-slate-300 block mb-1.5">
                Staff Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  id="staff-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter staff email address"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="staff-password" className="text-xs font-semibold text-slate-300 block mb-1.5">
                Staff Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  id="staff-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-2.5 p-1 text-slate-500 hover:text-slate-300 cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Save Password Checkbox */}
            <label className="flex items-center justify-between pt-0.5 cursor-pointer select-none">
              <span className="flex items-center space-x-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={rememberPassword}
                  onChange={(e) => setRememberPassword(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-amber-500 focus:ring-offset-0 cursor-pointer accent-amber-500"
                />
                <span>Save password on this device</span>
              </span>
              <span className="text-[10px] text-slate-500">Auto-fills next visit</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs uppercase tracking-wider transition-all shadow-lg shadow-amber-500/20 flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Sign In to Hotel Management</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-slate-600 mt-6">
          &copy; {new Date().getFullYear()} Hotel Shoreline Luxury Resort & Suites. All operations restricted to authorized staff.
        </p>
      </div>
    </div>
  );
}
