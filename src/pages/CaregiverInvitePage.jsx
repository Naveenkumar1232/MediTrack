import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  HeartPulse,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  AlertCircle,
  LogIn,
  UserPlus,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  validateCaregiverInviteToken,
  respondToCaregiverInviteToken,
} from '../services/caregiverService';
import {
  loginLocalAccount,
  logoutUser,
  registerLocalAccount,
} from '../services/authService';
import LoadingSpinner from '../components/LoadingSpinner';
import StatusBadge from '../components/StatusBadge';

export default function CaregiverInvitePage() {
  const { token } = useParams();
  const { user, refreshLocalSession } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [loadingInvite, setLoadingInvite] = useState(true);
  const [inviteError, setInviteError] = useState('');
  const [invitation, setInvitation] = useState(null);

  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register'
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [responding, setResponding] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingInvite(true);
    setInviteError('');

    validateCaregiverInviteToken(token)
      .then((res) => {
        if (cancelled) return;
        setInvitation(res.invitation);
        setEmail(res.invitation.caregiverEmail || '');
        if (res.invitation.caregiverName) {
          setFullName(res.invitation.caregiverName);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setInviteError(err.message || 'Invalid or expired invitation link.');
      })
      .finally(() => {
        if (!cancelled) setLoadingInvite(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthSubmitting(true);
    try {
      if (authMode === 'login') {
        await loginLocalAccount({ email: email.trim(), password });
      } else {
        await registerLocalAccount({ name: fullName.trim(), email: email.trim(), password });
      }
      await refreshLocalSession();
      toast.success('Signed in successfully.');
    } catch (err) {
      toast.error(err.message || 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRespond = async (action) => {
    setResponding(true);
    try {
      const res = await respondToCaregiverInviteToken({ token, action });
      setInvitation(res.invitation);
      if (action === 'accept') {
        toast.success('Invitation accepted! Redirecting to Caregiver Dashboard...');
        setTimeout(() => navigate('/caregivers'), 900);
      } else {
        toast.info('Invitation rejected.');
      }
    } catch (err) {
      toast.error(err.message || 'Could not process your response.');
    } finally {
      setResponding(false);
    }
  };

  const isMatchingUser =
    user &&
    invitation &&
    user.email?.toLowerCase() === invitation.caregiverEmail?.toLowerCase();

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-teal-50 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-lg bg-white rounded-3xl shadow-xl border border-slate-100 p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-sky-600 to-teal-500 text-white flex items-center justify-center">
              <HeartPulse className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Caregiver Invitation</h1>
              <p className="text-xs text-slate-500">MediTrack Smart Medicine Tracking</p>
            </div>
          </div>
          <Link
            to="/dashboard"
            className="text-xs font-semibold text-sky-600 hover:text-sky-700"
          >
            Dashboard
          </Link>
        </div>

        {loadingInvite ? (
          <LoadingSpinner label="Validating invitation token..." />
        ) : inviteError ? (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 space-y-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-rose-900">Invitation Unavailable</h2>
                <p className="text-sm text-rose-700 mt-1">{inviteError}</p>
              </div>
            </div>
            <Link
              to="/login"
              className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-white border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              Go to Sign In
            </Link>
          </div>
        ) : invitation ? (
          <>
            {/* Invitation Details Card */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-slate-900">
                  {invitation.patientName} invited you
                </p>
                <StatusBadge status={invitation.status} />
              </div>
              <p className="text-xs text-slate-600">
                Patient Email: <span className="font-medium">{invitation.patientEmail}</span>
              </p>
              <p className="text-xs text-slate-600">
                Invited Caregiver: <span className="font-medium">{invitation.caregiverEmail}</span>
              </p>
              <div className="pt-2 border-t border-slate-200 text-xs text-slate-700 space-y-1">
                <p className="font-semibold text-slate-800">Granted Permissions:</p>
                <p>
                  • Adherence &amp; medicine status:{' '}
                  <strong>
                    {invitation.permissions?.viewAdherence ? 'Enabled' : 'Disabled'}
                  </strong>
                </p>
                <p>
                  • Missed-dose alerts:{' '}
                  <strong>
                    {invitation.permissions?.missedDoseAlerts ? 'Enabled' : 'Disabled'}
                  </strong>
                </p>
              </div>
            </div>

            {invitation.status !== 'pending' ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 space-y-3">
                <p>
                  This invitation has already been{' '}
                  <strong className="capitalize">{invitation.status}</strong>.
                </p>
                <Link
                  to="/caregivers"
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700"
                >
                  Open Caregiver Dashboard
                </Link>
              </div>
            ) : !user ? (
              /* Step 3: Sign in or Create Caregiver Account */
              <div className="space-y-4">
                <div className="flex rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setAuthMode('login')}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg transition ${
                      authMode === 'login'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Sign In as Caregiver
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode('register')}
                    className={`flex-1 py-2 text-xs font-semibold rounded-lg transition ${
                      authMode === 'register'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Create Caregiver Account
                  </button>
                </div>

                <form onSubmit={handleAuth} className="space-y-3">
                  {authMode === 'register' && (
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Your Full Name *
                      </label>
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Caregiver Name"
                        required
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Caregiver Email *
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Password *
                    </label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      required
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition disabled:opacity-60"
                  >
                    {authMode === 'login' ? (
                      <LogIn className="h-4 w-4" />
                    ) : (
                      <UserPlus className="h-4 w-4" />
                    )}
                    <span>
                      {authSubmitting
                        ? 'Please wait...'
                        : authMode === 'login'
                        ? 'Sign In to Respond'
                        : 'Create Account & Continue'}
                    </span>
                  </button>
                </form>
              </div>
            ) : !isMatchingUser ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
                <p className="text-xs text-amber-900">
                  You are currently signed in as <strong>{user.email}</strong>, but this
                  invitation was sent to <strong>{invitation.caregiverEmail}</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => logoutUser()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out &amp; Switch Account</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0" />
                  Signed in as <strong>{user.email}</strong>. Choose whether to accept or decline
                  this caregiver request.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleRespond('accept')}
                    disabled={responding}
                    className="py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{responding ? 'Processing...' : 'Accept Invitation'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespond('reject')}
                    disabled={responding}
                    className="py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-sm font-semibold flex items-center justify-center gap-2 transition disabled:opacity-60"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>Reject Invitation</span>
                  </button>
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
