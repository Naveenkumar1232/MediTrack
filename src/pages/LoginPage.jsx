import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  HeartPulse,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  loginWithEmail,
  registerWithEmail,
  loginWithGoogle,
  sendPasswordReset,
} from '../services/authService';
import { isDemoMode } from '../config/firebase';

export default function LoginPage() {
  const { user, isFirebaseConfigured, refreshLocalSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login'); // 'login' | 'signup' | 'forgot'
  const [name, setName] = useState('');
  const [email, setEmail] = useState(isDemoMode ? 'demo@meditrack.app' : '');
  const [password, setPassword] = useState(isDemoMode ? 'Demo@123' : '');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resetSent, setResetSent] = useState(false);

  if (user) {
    return <Navigate to="/dashboard" replace />;
  }

  const validate = () => {
    if (mode === 'signup' && name.trim().length < 2) {
      return 'Please enter your full name (at least 2 characters).';
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return 'Please enter a valid email address.';
    }
    if (mode !== 'forgot' && password.length < 6) {
      return 'Password must be at least 6 characters long.';
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResetSent(false);

    if (isDemoMode) {
      if (mode === 'forgot') {
        setResetSent(true);
        toast.success('Local mode: password reset is not required or create a new local account.');
        return;
      }

      const validationError = validate();
      if (validationError) {
        setError(validationError);
        return;
      }

      setSubmitting(true);
      try {
        if (mode === 'login') {
          await loginWithEmail({ email: email.trim(), password });
          await refreshLocalSession();
          toast.success('Signed in to MediTrack!');
          navigate('/dashboard');
        } else if (mode === 'signup') {
          await registerWithEmail({ name: name.trim(), email: email.trim(), password });
          await refreshLocalSession();
          toast.success('Account created and signed in!');
          navigate('/dashboard');
        }
      } catch (err) {
        const msg = err.message || 'Authentication failed.';
        setError(msg);
        toast.error(msg);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!isFirebaseConfigured) {
      setError('Firebase is not configured yet. Copy .env.example to .env and add your Firebase keys.');
      return;
    }

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await loginWithEmail({ email: email.trim(), password });
        toast.success('Welcome back to MediTrack!');
        navigate('/dashboard');
      } else if (mode === 'signup') {
        await registerWithEmail({ name: name.trim(), email: email.trim(), password });
        toast.success('Account created! Complete your profile setup.');
        navigate('/onboarding');
      } else if (mode === 'forgot') {
        await sendPasswordReset(email.trim());
        setResetSent(true);
        toast.success('Password reset link sent to your email.');
      }
    } catch (err) {
      const msg = err.message?.replace('Firebase: ', '') || 'Authentication failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    if (isDemoMode || !isFirebaseConfigured) {
      setSubmitting(true);
      try {
        await loginWithEmail({ email: 'demo@meditrack.app', password: 'Demo@123' });
        await refreshLocalSession();
        toast.success('Signed in with local Demo Account!');
        navigate('/dashboard');
      } catch (err) {
        const msg = err.message || 'Demo sign-in failed.';
        setError(msg);
        toast.error(msg);
      } finally {
        setSubmitting(false);
      }
      return;
    }
    setSubmitting(true);
    try {
      await loginWithGoogle();
      toast.success('Signed in with Google!');
      navigate('/dashboard');
    } catch (err) {
      const msg = err.message?.replace('Firebase: ', '') || 'Google sign-in failed.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-teal-50 flex flex-col lg:flex-row">
      {/* Left branding panel */}
      <div className="lg:w-1/2 bg-gradient-to-br from-sky-700 via-sky-600 to-teal-600 text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center">
              <HeartPulse className="h-6 w-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">MediTrack</h1>
              <p className="text-xs text-sky-100">Medicine Reminder & Smart Tracking</p>
            </div>
          </div>

          <div className="mt-12 lg:mt-20 max-w-lg">
            <h2 className="text-3xl sm:text-4xl font-bold leading-tight">
              Stay on top of every dose, refill, and health milestone.
            </h2>
            <p className="mt-4 text-sky-100 text-base leading-relaxed">
              Manage prescriptions, receive timely reminders, track adherence analytics, monitor
              medication stock, and ask your AI Medicine Assistant in real time.
            </p>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="rounded-2xl bg-white/10 backdrop-blur-xs p-4 border border-white/15">
            <p className="font-semibold">Smart Reminders</p>
            <p className="text-sky-100 text-xs mt-1">Daily, weekly & custom schedules</p>
          </div>
          <div className="rounded-2xl bg-white/10 backdrop-blur-xs p-4 border border-white/15">
            <p className="font-semibold">Stock Tracking</p>
            <p className="text-sky-100 text-xs mt-1">Automatic refill warnings</p>
          </div>
          <div className="rounded-2xl bg-white/10 backdrop-blur-xs p-4 border border-white/15">
            <p className="font-semibold">AI Medicine Assistant</p>
            <p className="text-sky-100 text-xs mt-1">Record-grounded guidance</p>
          </div>
        </div>
      </div>

      {/* Right auth card */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-100 p-7 sm:p-9">
          {!isFirebaseConfigured && !isDemoMode && (
            <div className="mb-5 rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Firebase Setup Required</p>
                <p className="mt-0.5">
                  Copy <code className="font-mono">.env.example</code> to{' '}
                  <code className="font-mono">.env</code> and add your Firebase Web App keys to
                  enable authentication and Firestore.
                </p>
              </div>
            </div>
          )}

          {mode !== 'forgot' && (
            <div className="flex rounded-xl bg-slate-100 p-1 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError('');
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                  mode === 'signup'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          <div className="mb-6">
            <h3 className="text-2xl font-bold text-slate-900">
              {mode === 'login' && 'Welcome back'}
              {mode === 'signup' && 'Create your account'}
              {mode === 'forgot' && 'Reset your password'}
            </h3>
            <p className="text-sm text-slate-500 mt-1">
              {mode === 'login' && 'Sign in to access your medication dashboard.'}
              {mode === 'signup' && 'Start tracking your medicines and adherence today.'}
              {mode === 'forgot' && 'Enter your email and we will send a reset link.'}
            </p>
          </div>

          {error && (
            <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-rose-700 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {resetSent && (
            <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>Password reset email sent! Check your inbox.</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <User className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 outline-none text-sm"
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 outline-none text-sm"
                  required
                />
              </div>
            </div>

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-sm font-medium text-slate-700">Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError('');
                      }}
                      className="text-xs font-medium text-sky-600 hover:text-sky-700"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-200 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 outline-none text-sm"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-60"
            >
              <span>
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Reset Link'}
              </span>
              {!submitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          {mode === 'forgot' ? (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setResetSent(false);
              }}
              className="mt-5 w-full text-center text-sm font-medium text-sky-600 hover:text-sky-700"
            >
              Back to Sign In
            </button>
          ) : (
            <>
              <div className="my-6 flex items-center gap-3">
                <div className="h-px bg-slate-200 flex-1" />
                <span className="text-xs font-medium text-slate-400 uppercase">or</span>
                <div className="h-px bg-slate-200 flex-1" />
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium text-sm flex items-center justify-center gap-2.5 transition disabled:opacity-60"
              >
                {isDemoMode || !isFirebaseConfigured ? (
                  <>
                    <HeartPulse className="h-4.5 w-4.5 text-sky-600" />
                    <span>Quick Demo Sign In (demo@meditrack.app)</span>
                  </>
                ) : (
                  <>
                    <svg className="h-4.5 w-4.5" viewBox="0 0 24 24">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    <span>Continue with Google</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
