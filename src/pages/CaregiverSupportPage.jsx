import { useCallback, useEffect, useState } from 'react';
import {
  Users,
  UserPlus,
  ShieldCheck,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Eye,
  Send,
  SlidersHorizontal,
  Copy,
  Check,
  Clock,
  Pill,
  RefreshCw,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  fetchPatientCaregivers,
  createCaregiverInvite,
  resendCaregiverInvite,
  updateBackendCaregiverPermissions,
  removeBackendCaregiver,
  fetchCaregiverDashboardData,
  respondToPendingCaregiverInvite,
  markBackendCaregiverNotificationRead,
} from '../services/caregiverService';
import { calculateAdherenceStats } from '../utils/adherenceUtils';
import {
  formatTime12h,
  getLocalDateString,
  getLocalTimeString,
  getScheduledDosesForDate,
} from '../utils/dateUtils';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import ConfirmDialog from '../components/ConfirmDialog';
import LoadingSpinner from '../components/LoadingSpinner';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function CaregiverSupportPage() {
  const { user, userProfile } = useAuth();
  const toast = useToast();

  const [myCaregivers, setMyCaregivers] = useState([]);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [loadingCaregivers, setLoadingCaregivers] = useState(true);

  const [caregiverName, setCaregiverName] = useState('');
  const [caregiverEmail, setCaregiverEmail] = useState('');
  const [permAdherence, setPermAdherence] = useState(true);
  const [permMissed, setPermMissed] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [inviteFeedback, setInviteFeedback] = useState(null); // { type: 'success' | 'warning' | 'error', message, inviteLink? }
  const [copiedLink, setCopiedLink] = useState(false);

  const [resendingId, setResendingId] = useState('');
  const [editingPermissionsTarget, setEditingPermissionsTarget] = useState(null);
  const [editViewAdherence, setEditViewAdherence] = useState(true);
  const [editMissedAlerts, setEditMissedAlerts] = useState(true);
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState(null);

  // Caregiver Dashboard state
  const [dashboardData, setDashboardData] = useState({
    pendingInvites: [],
    connectedPatients: [],
    notifications: [],
  });
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [respondingInviteId, setRespondingInviteId] = useState('');

  const loadAll = useCallback(async () => {
    if (!user) return;
    try {
      const [caregiverRes, dashRes] = await Promise.all([
        fetchPatientCaregivers(),
        fetchCaregiverDashboardData(),
      ]);
      setMyCaregivers(caregiverRes.caregivers || []);
      setSmtpConfigured(Boolean(caregiverRes.smtpConfigured));
      setDashboardData(dashRes);
      if (
        dashRes.connectedPatients?.length > 0 &&
        !dashRes.connectedPatients.some((p) => p.patient?.uid === selectedPatientId)
      ) {
        setSelectedPatientId(dashRes.connectedPatients[0].patient.uid);
      }
    } catch (err) {
      toast.error(err.message || 'Could not load caregiver data.');
    } finally {
      setLoadingCaregivers(false);
      setLoadingDashboard(false);
    }
  }, [user, selectedPatientId, toast]);

  useEffect(() => {
    loadAll();
    const interval = setInterval(loadAll, 15000);
    return () => clearInterval(interval);
  }, [loadAll]);

  const handleInvite = async (e) => {
    e.preventDefault();
    setInviteFeedback(null);

    const emailTrimmed = caregiverEmail.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(emailTrimmed)) {
      const msg = 'Please enter a valid caregiver email address.';
      setInviteFeedback({ type: 'error', message: msg });
      toast.error(msg);
      return;
    }

    if (emailTrimmed === (user?.email || '').toLowerCase()) {
      const msg = 'You cannot invite your own email as a caregiver.';
      setInviteFeedback({ type: 'error', message: msg });
      toast.error(msg);
      return;
    }

    if (
      myCaregivers.some(
        (cg) =>
          cg.caregiverEmail?.toLowerCase() === emailTrimmed &&
          (cg.status === 'pending' || cg.status === 'accepted')
      )
    ) {
      const msg = 'This caregiver email has already been invited.';
      setInviteFeedback({ type: 'error', message: msg });
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await createCaregiverInvite({
        patientName: userProfile?.fullName || user?.displayName || 'Patient',
        caregiverName: caregiverName.trim(),
        caregiverEmail: emailTrimmed,
        permissions: {
          viewAdherence: permAdherence,
          missedDoseAlerts: permMissed,
        },
      });

      setCaregiverName('');
      setCaregiverEmail('');
      await loadAll();

      if (res.emailSent) {
        setInviteFeedback({
          type: 'success',
          message: res.emailMessage,
          inviteLink: res.inviteLink,
        });
        toast.success(`Invitation sent to ${emailTrimmed}.`);
      } else {
        setInviteFeedback({
          type: 'warning',
          message: res.emailMessage,
          inviteLink: res.inviteLink,
        });
        toast.info('Invitation saved as Pending. Share the invitation link or configure Gmail SMTP.');
      }
    } catch (err) {
      setInviteFeedback({
        type: 'error',
        message: err.message || 'Could not create caregiver invitation.',
      });
      toast.error(err.message || 'Could not create caregiver invitation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async (cg) => {
    setResendingId(cg.id);
    setInviteFeedback(null);
    try {
      const res = await resendCaregiverInvite(cg.id);
      await loadAll();
      setInviteFeedback({
        type: res.emailSent ? 'success' : 'warning',
        message: res.emailMessage,
        inviteLink: res.inviteLink,
      });
      if (res.emailSent) {
        toast.success(`Invitation resent to ${cg.caregiverEmail}.`);
      } else {
        toast.info('Fresh invitation link generated and saved as Pending.');
      }
    } catch (err) {
      toast.error(err.message || 'Could not resend invitation.');
    } finally {
      setResendingId('');
    }
  };

  const openEditPermissions = (cg) => {
    setEditingPermissionsTarget(cg);
    setEditViewAdherence(cg.permissions?.viewAdherence !== false);
    setEditMissedAlerts(cg.permissions?.missedDoseAlerts !== false);
  };

  const handleSavePermissions = async (e) => {
    e.preventDefault();
    if (!editingPermissionsTarget) return;
    setSavingPermissions(true);
    try {
      await updateBackendCaregiverPermissions(editingPermissionsTarget.id, {
        viewAdherence: editViewAdherence,
        missedDoseAlerts: editMissedAlerts,
      });
      await loadAll();
      toast.success('Caregiver permissions updated.');
      setEditingPermissionsTarget(null);
    } catch (err) {
      toast.error(err.message || 'Could not update permissions.');
    } finally {
      setSavingPermissions(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    setSubmitting(true);
    try {
      await removeBackendCaregiver(revokeTarget.id);
      await loadAll();
      toast.success('Caregiver access removed.');
      setRevokeTarget(null);
    } catch (err) {
      toast.error(err.message || 'Failed to remove caregiver.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRespondPending = async (invite, action) => {
    setRespondingInviteId(invite.id);
    try {
      await respondToPendingCaregiverInvite({ invitationId: invite.id, action });
      await loadAll();
      toast.success(
        action === 'accept'
          ? `Accepted caregiver invitation from ${invite.patientName}.`
          : 'Invitation rejected.'
      );
    } catch (err) {
      toast.error(err.message || 'Failed to respond to invitation.');
    } finally {
      setRespondingInviteId('');
    }
  };

  const handleMarkAlertRead = async (alertId) => {
    try {
      await markBackendCaregiverNotificationRead(alertId);
      await loadAll();
    } catch (err) {
      toast.error(err.message || 'Could not mark alert as read.');
    }
  };

  const handleCopyInviteLink = async (link) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      toast.success('Invitation link copied.');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error('Could not copy link automatically.');
    }
  };

  const activePatientEntry = dashboardData.connectedPatients.find(
    (item) => item.patient?.uid === selectedPatientId
  );

  const activePatientComputed = (() => {
    if (!activePatientEntry) return null;
    const { invitation, patient, medicines, reminders, doseRecords, missedAlerts } =
      activePatientEntry;
    const canViewAdherence = invitation.permissions?.viewAdherence === true;
    const canViewMissedAlerts = invitation.permissions?.missedDoseAlerts === true;

    if (!canViewAdherence) {
      return {
        invitation,
        patient,
        canViewAdherence,
        canViewMissedAlerts,
        missedAlerts,
      };
    }

    const tz = patient?.timezone;
    const todayStr = getLocalDateString(new Date(), tz);
    const nowTimeStr = getLocalTimeString(new Date(), tz);
    const stats = calculateAdherenceStats({
      medicines,
      reminders,
      doseRecords,
      days: 7,
      timeZone: tz,
    });
    const todaySlots = getScheduledDosesForDate({
      dateStr: todayStr,
      medicines,
      reminders,
      doseRecords,
      todayStr,
      nowTimeStr,
    });
    const upcomingSlots = todaySlots.filter((s) => s.status === 'upcoming');

    return {
      invitation,
      patient,
      medicines,
      stats,
      todaySlots,
      upcomingSlots,
      canViewAdherence,
      canViewMissedAlerts,
      missedAlerts,
    };
  })();

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Caregiver Support</h1>
          <p className="text-sm text-slate-500">
            Share medication adherence with trusted caregivers or monitor patients who granted you
            access.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 w-fit"
        >
          <RefreshCw className="h-3.5 w-3.5 text-sky-600" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Main Two-Column Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* A. Invite a Caregiver Section */}
        <form
          onSubmit={handleInvite}
          className="lg:col-span-5 bg-white rounded-2xl border border-slate-100 shadow-xs p-6 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-sky-600" />
            <h2 className="text-base font-bold text-slate-900">Invite a Caregiver</h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Caregiver Name (Optional)
            </label>
            <input
              type="text"
              value={caregiverName}
              onChange={(e) => setCaregiverName(e.target.value)}
              placeholder="e.g. Sarah Morgan"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Caregiver Email *
            </label>
            <input
              type="email"
              value={caregiverEmail}
              onChange={(e) => setCaregiverEmail(e.target.value)}
              placeholder="caregiver@example.com"
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15"
            />
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center justify-between text-sm text-slate-700 cursor-pointer">
              <span>Share adherence &amp; medicine status</span>
              <input
                type="checkbox"
                checked={permAdherence}
                onChange={(e) => setPermAdherence(e.target.checked)}
                className="h-4 w-4 accent-sky-600 rounded"
              />
            </label>
            <label className="flex items-center justify-between text-sm text-slate-700 cursor-pointer">
              <span>Share missed-dose alerts</span>
              <input
                type="checkbox"
                checked={permMissed}
                onChange={(e) => setPermMissed(e.target.checked)}
                className="h-4 w-4 accent-sky-600 rounded"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition disabled:opacity-60"
          >
            {submitting ? 'Sending Invitation...' : 'Authorize & Invite Caregiver'}
          </button>

          <p className="text-[11px] text-slate-500 flex items-start gap-1.5 leading-relaxed">
            <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0 mt-0.5" />
            <span>
              Caregiver invitations, tokens, and permissions are enforced on the backend server.
              Local storage alone is preserved only for local browser medicine data and cannot
              securely authorize remote caregivers across devices.
              {!smtpConfigured &&
                ' (Gmail SMTP is not configured in .env; invitations are saved as Pending with a shareable link.)'}
            </span>
          </p>

          {inviteFeedback && (
            <div
              role="alert"
              className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                inviteFeedback.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : inviteFeedback.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <p className="font-medium">{inviteFeedback.message}</p>
              {inviteFeedback.inviteLink && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    readOnly
                    value={inviteFeedback.inviteLink}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-mono text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyInviteLink(inviteFeedback.inviteLink)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Link
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </form>

        {/* B. Authorized Caregivers Section */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-100 shadow-xs p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Your Authorized Caregivers</h2>
            <span className="text-xs font-medium text-slate-500">
              {myCaregivers.length} {myCaregivers.length === 1 ? 'caregiver' : 'caregivers'}
            </span>
          </div>

          {loadingCaregivers ? (
            <LoadingSpinner label="Loading caregivers..." />
          ) : myCaregivers.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No caregivers added"
              description="Invite a family member or caregiver so they can support your medication routine."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {myCaregivers.map((cg) => (
                <div
                  key={cg.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900">
                        {cg.caregiverName || cg.caregiverEmail}
                      </p>
                      <StatusBadge
                        status={cg.status}
                        customLabel={cg.isExpired ? 'Expired' : undefined}
                      />
                    </div>
                    <p className="text-xs text-slate-500">{cg.caregiverEmail}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                      <span
                        className={`px-2 py-0.5 rounded-md border ${
                          cg.permissions?.viewAdherence
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        Adherence &amp; Status: {cg.permissions?.viewAdherence ? 'On' : 'Off'}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border ${
                          cg.permissions?.missedDoseAlerts
                            ? 'bg-teal-50 text-teal-700 border-teal-200'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        Missed-Dose Alerts: {cg.permissions?.missedDoseAlerts ? 'On' : 'Off'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {cg.status !== 'accepted' && (
                      <button
                        type="button"
                        onClick={() => handleResend(cg)}
                        disabled={resendingId === cg.id}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-60"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>{resendingId === cg.id ? 'Resending...' : 'Resend Invitation'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditPermissions(cg)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>Edit Permissions</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRevokeTarget(cg)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remove Caregiver</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* C. Caregiver Dashboard Section */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Caregiver Dashboard</h2>
            <p className="text-xs text-slate-500">
              Pending invitations for {user?.email} and authorized patient medication tracking.
            </p>
          </div>
          {dashboardData.notifications.filter((n) => !n.isRead).length > 0 && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 w-fit">
              <AlertTriangle className="h-3.5 w-3.5" />
              {dashboardData.notifications.filter((n) => !n.isRead).length} unread missed-dose alert(s)
            </span>
          )}
        </div>

        {loadingDashboard ? (
          <LoadingSpinner label="Loading caregiver dashboard..." />
        ) : (
          <>
            {/* Pending Invitations Received */}
            {dashboardData.pendingInvites.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Pending Invitations for You
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {dashboardData.pendingInvites.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-900">{inv.patientName}</p>
                        <p className="text-xs text-slate-600">{inv.patientEmail}</p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          Permissions:{' '}
                          {[
                            inv.permissions?.viewAdherence && 'Adherence & Medicines',
                            inv.permissions?.missedDoseAlerts && 'Missed-Dose Alerts',
                          ]
                            .filter(Boolean)
                            .join(', ') || 'None'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleRespondPending(inv, 'accept')}
                          disabled={respondingInviteId === inv.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondPending(inv, 'reject')}
                          disabled={respondingInviteId === inv.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-semibold disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Connected Patients */}
            {dashboardData.connectedPatients.length === 0 ? (
              <p className="text-sm text-slate-500">
                No patients are currently connected to your account ({user?.email}). Accept an
                invitation link from a patient to monitor their schedule and adherence.
              </p>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap gap-2">
                  {dashboardData.connectedPatients.map((entry) => {
                    const active = entry.patient.uid === selectedPatientId;
                    return (
                      <button
                        key={entry.patient.uid}
                        type="button"
                        onClick={() => setSelectedPatientId(entry.patient.uid)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold border transition ${
                          active
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>{entry.patient.fullName}</span>
                      </button>
                    );
                  })}
                </div>

                {activePatientComputed && (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-5 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          {activePatientComputed.patient.fullName}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {activePatientComputed.patient.email} • Read-only caregiver access
                        </p>
                      </div>
                      {activePatientComputed.canViewAdherence && (
                        <div className="px-3.5 py-2 rounded-xl bg-white border border-sky-200 text-xs font-semibold text-sky-700 w-fit">
                          7-Day Adherence: {activePatientComputed.stats.adherencePercentage}% (
                          {activePatientComputed.stats.totalTaken}/
                          {activePatientComputed.stats.totalScheduled} doses)
                        </div>
                      )}
                    </div>

                    {/* Permission 1: Adherence, Medicines, Schedule, Upcoming */}
                    {!activePatientComputed.canViewAdherence ? (
                      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
                        The patient has disabled <strong>Share adherence &amp; medicine status</strong>{' '}
                        for your account. Medicine schedules and adherence details are hidden.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                            <Pill className="h-4 w-4 text-sky-600" /> Today&apos;s Medicine
                            Schedule ({activePatientComputed.todaySlots.length})
                          </h4>
                          {activePatientComputed.todaySlots.length === 0 ? (
                            <p className="text-xs text-slate-500">No doses scheduled today.</p>
                          ) : (
                            <div className="space-y-2">
                              {activePatientComputed.todaySlots.map((slot) => (
                                <div
                                  key={slot.key}
                                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-100"
                                >
                                  <div>
                                    <p className="text-xs font-bold text-slate-900">
                                      {slot.medicineName}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      {formatTime12h(slot.scheduledTime)} • {slot.dosage}
                                    </p>
                                  </div>
                                  <StatusBadge status={slot.status} />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                            <Clock className="h-4 w-4 text-teal-600" /> Upcoming Reminders (
                            {activePatientComputed.upcomingSlots.length})
                          </h4>
                          {activePatientComputed.upcomingSlots.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              No upcoming reminders remaining today.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {activePatientComputed.upcomingSlots.map((slot) => (
                                <div
                                  key={slot.key}
                                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-teal-50/50 border border-teal-100"
                                >
                                  <div>
                                    <p className="text-xs font-bold text-slate-900">
                                      {slot.medicineName}
                                    </p>
                                    <p className="text-[11px] text-slate-600">
                                      Due at {formatTime12h(slot.scheduledTime)} • {slot.dosage}
                                    </p>
                                  </div>
                                  <StatusBadge status="upcoming" />
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Permission 2: Missed-Dose Alerts */}
                    {!activePatientComputed.canViewMissedAlerts ? (
                      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
                        The patient has disabled <strong>Share missed-dose alerts</strong> for your
                        account.
                      </div>
                    ) : (
                      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                          <AlertTriangle className="h-4 w-4 text-rose-600" /> Missed-Dose Alerts (
                          {activePatientComputed.missedAlerts.length})
                        </h4>
                        {activePatientComputed.missedAlerts.length === 0 ? (
                          <p className="text-xs text-slate-500">No missed-dose alerts recorded.</p>
                        ) : (
                          <div className="space-y-2">
                            {activePatientComputed.missedAlerts.map((alert) => (
                              <div
                                key={alert.id}
                                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border text-xs ${
                                  alert.isRead
                                    ? 'bg-slate-50 border-slate-100 text-slate-600'
                                    : 'bg-rose-50 border-rose-200 text-rose-900'
                                }`}
                              >
                                <div>
                                  <p className="font-bold">
                                    Missed Dose: {alert.medicineName}
                                    {alert.dosage ? ` (${alert.dosage})` : ''}
                                  </p>
                                  <p className="mt-0.5">
                                    Scheduled: {alert.doseDate} at{' '}
                                    {formatTime12h(alert.scheduledTime)} • Alerted:{' '}
                                    {new Date(alert.missedAt || alert.createdAt).toLocaleString()}
                                  </p>
                                </div>
                                {!alert.isRead && (
                                  <button
                                    type="button"
                                    onClick={() => handleMarkAlertRead(alert.id)}
                                    className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 w-fit"
                                  >
                                    Mark Read
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Edit Permissions Modal */}
      {editingPermissionsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSavePermissions}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Edit Caregiver Permissions</h3>
              <button
                type="button"
                onClick={() => setEditingPermissionsTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Caregiver:{' '}
              <strong>
                {editingPermissionsTarget.caregiverName || editingPermissionsTarget.caregiverEmail}
              </strong>
            </p>
            <div className="space-y-3 py-1">
              <label className="flex items-center justify-between text-sm text-slate-700 cursor-pointer">
                <span>Share adherence &amp; medicine status</span>
                <input
                  type="checkbox"
                  checked={editViewAdherence}
                  onChange={(e) => setEditViewAdherence(e.target.checked)}
                  className="h-4 w-4 accent-sky-600"
                />
              </label>
              <label className="flex items-center justify-between text-sm text-slate-700 cursor-pointer">
                <span>Share missed-dose alerts</span>
                <input
                  type="checkbox"
                  checked={editMissedAlerts}
                  onChange={(e) => setEditMissedAlerts(e.target.checked)}
                  className="h-4 w-4 accent-sky-600"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPermissionsTarget(null)}
                className="px-4 py-2 rounded-xl text-sm bg-slate-100 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingPermissions}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-60"
              >
                {savingPermissions ? 'Saving...' : 'Save Permissions'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Remove Caregiver"
        message={`Remove ${revokeTarget?.caregiverEmail} from your authorized caregivers? They will immediately lose access to your adherence data and alerts.`}
        confirmLabel="Remove Caregiver"
        loading={submitting}
        onConfirm={handleRevoke}
        onCancel={() => setRevokeTarget(null)}
      />
    </div>
  );
}
