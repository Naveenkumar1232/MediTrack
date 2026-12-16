import { useEffect, useState } from 'react';
import {
  Users,
  UserPlus,
  ShieldCheck,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Eye,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  subscribeToCaregivers,
  subscribeToSharedPatients,
  inviteCaregiver,
  acceptCaregiverInvite,
  updateCaregiverPermissions,
  revokeCaregiverAccess,
  fetchAuthorizedPatientData,
} from '../services/caregiverService';
import { calculateAdherenceStats } from '../utils/adherenceUtils';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import ConfirmDialog from '../components/ConfirmDialog';
import { sendCaregiverInvitationEmail } from '../services/caregiverEmailService';

export default function CaregiverSupportPage() {
  const { user, userProfile } = useAuth();
  const toast = useToast();

  const [myCaregivers, setMyCaregivers] = useState([]);
  const [sharedPatients, setSharedPatients] = useState([]);
  const [caregiverEmail, setCaregiverEmail] = useState('');
  const [caregiverName, setCaregiverName] = useState('');
  const [emailDraft, setEmailDraft] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailSendingId, setEmailSendingId] = useState('');
  const [permAdherence, setPermAdherence] = useState(true);
  const [permMissed, setPermMissed] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState(null);

  const [selectedPatientData, setSelectedPatientData] = useState(null);
  const [loadingPatient, setLoadingPatient] = useState(false);

  useEffect(() => {
    if (!user) return;
    const unsub1 = subscribeToCaregivers(user.uid, setMyCaregivers);
    const unsub2 = subscribeToSharedPatients(user.email, setSharedPatients);
    return () => {
      unsub1();
      unsub2();
    };
  }, [user]);

  const sendInvitationEmail = async (invitation) => {
    setEmailSendingId(invitation.id || invitation.caregiverEmail);
    setEmailError('');
    try {
      await sendCaregiverInvitationEmail({
        patientName: invitation.patientName,
        patientEmail: invitation.patientEmail,
        caregiverName: invitation.caregiverName,
        caregiverEmail: invitation.caregiverEmail,
        permissions: invitation.permissions,
      });
      setEmailDraft('');
      toast.success(`Invitation email sent to ${invitation.caregiverEmail}.`);
    } catch (err) {
      setEmailError(err.message || 'Invitation email could not be sent.');
      toast.error(err.message || 'Invitation email could not be sent.');
    } finally {
      setEmailSendingId('');
    }
  };

  const handleInvite = async (e) => {
    e.preventDefault();
    if (!caregiverEmail.trim()) return;
    setSubmitting(true);
    const invitation = {
      patientName: userProfile?.fullName || user.displayName || 'Patient',
      patientEmail: user.email,
      caregiverEmail: caregiverEmail.trim(),
      caregiverName: caregiverName.trim(),
      permissions: {
        viewAdherence: permAdherence,
        missedDoseAlerts: permMissed,
      },
    };
    try {
      await inviteCaregiver({
        patientUserId: user.uid,
        ...invitation,
      });
      const emailUrl = new URLSearchParams({
        subject: `${invitation.patientName} invited you to MediTrack`,
        body: [
          `Hello${invitation.caregiverName ? ` ${invitation.caregiverName}` : ''},`,
          '',
          `${invitation.patientName} invited you to support their medicine tracking on MediTrack.`,
          `Requested permissions: ${[
            invitation.permissions.viewAdherence && 'adherence and medicine status',
            invitation.permissions.missedDoseAlerts && 'missed-dose alerts',
          ]
            .filter(Boolean)
            .join(', ') || 'none selected'}.`,
          '',
          'This local demo invitation does not grant remote access to health records.',
        ].join('\n'),
      });
      setEmailDraft(`mailto:${encodeURIComponent(invitation.caregiverEmail)}?${emailUrl.toString()}`);
      setCaregiverEmail('');
      setCaregiverName('');
      await sendInvitationEmail({ ...invitation, id: `${user.uid}_${invitation.caregiverEmail}` });
    } catch (err) {
      toast.error(err.message || 'Could not invite caregiver.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget) return;
    setSubmitting(true);
    try {
      await revokeCaregiverAccess(revokeTarget.id);
      toast.success('Caregiver access revoked.');
      setRevokeTarget(null);
    } catch (err) {
      toast.error(err.message || 'Failed to revoke access.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptInvite = async (invite) => {
    try {
      await acceptCaregiverInvite(
        invite.id,
        user.uid,
        userProfile?.fullName || user.displayName || ''
      );
      toast.success(`You are now an active caregiver for ${invite.patientName}.`);
    } catch (err) {
      toast.error(err.message || 'Failed to accept invitation.');
    }
  };

  const handleViewPatient = async (invite) => {
    setLoadingPatient(true);
    try {
      const data = await fetchAuthorizedPatientData(invite.patientUserId, user.email);
      const stats = calculateAdherenceStats({
        medicines: data.medicines,
        reminders: data.reminders,
        doseRecords: data.doseRecords,
        days: 7,
        timeZone: data.patient?.timezone,
      });
      setSelectedPatientData({ ...data, stats, invite });
    } catch (err) {
      toast.error(err.message || 'Unable to load shared patient records.');
    } finally {
      setLoadingPatient(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Caregiver Support</h1>
        <p className="text-sm text-slate-500">
          Share medication adherence with trusted caregivers or monitor patients who granted you
          access.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Invite Caregiver Form */}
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
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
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
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
            />
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center justify-between text-sm text-slate-700 cursor-pointer">
              <span>Share adherence &amp; medicine status</span>
              <input
                type="checkbox"
                checked={permAdherence}
                onChange={(e) => setPermAdherence(e.target.checked)}
                className="h-4 w-4 accent-sky-600"
              />
            </label>
            <label className="flex items-center justify-between text-sm text-slate-700 cursor-pointer">
              <span>Share missed-dose alerts</span>
              <input
                type="checkbox"
                checked={permMissed}
                onChange={(e) => setPermMissed(e.target.checked)}
                className="h-4 w-4 accent-sky-600"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition disabled:opacity-60"
          >
            {submitting ? 'Sending Invite...' : 'Authorize & Invite Caregiver'}
          </button>

          <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0" />
            Saved locally. Automatic email needs Gmail SMTP configured in .env; email does not grant remote data access.
          </p>
          {emailError && (
            <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {emailError}
            </p>
          )}
          {emailDraft && (
            <a
              href={emailDraft}
              className="block rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-center text-sm font-semibold text-slate-700 hover:bg-slate-100"
            >
              Open email draft instead
            </a>
          )}
        </form>

        {/* My Authorized Caregivers */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-100 shadow-xs p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Your Authorized Caregivers</h2>
          {myCaregivers.length === 0 ? (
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
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-slate-900">
                        {cg.caregiverName || cg.caregiverEmail}
                      </p>
                      <StatusBadge status={cg.status} />
                    </div>
                    <p className="text-xs text-slate-500">{cg.caregiverEmail}</p>
                    <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-600">
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cg.permissions?.viewAdherence !== false}
                          onChange={(e) =>
                            updateCaregiverPermissions(cg.id, {
                              ...cg.permissions,
                              viewAdherence: e.target.checked,
                            })
                          }
                          className="accent-sky-600"
                        />
                        Adherence
                      </label>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cg.permissions?.missedDoseAlerts !== false}
                          onChange={(e) =>
                            updateCaregiverPermissions(cg.id, {
                              ...cg.permissions,
                              missedDoseAlerts: e.target.checked,
                            })
                          }
                          className="accent-sky-600"
                        />
                        Missed Alerts
                      </label>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {cg.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => sendInvitationEmail(cg)}
                        disabled={emailSendingId === cg.id}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-60"
                      >
                        {emailSendingId === cg.id ? 'Sending...' : 'Send invite email'}
                      </button>
                    )}
                    <button
                      onClick={() => setRevokeTarget(cg)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold transition w-fit"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Revoke Access</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Patients Sharing With Me */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-6 space-y-4">
        <h2 className="text-base font-bold text-slate-900">Patients You Care For</h2>
        {sharedPatients.length === 0 ? (
          <p className="text-sm text-slate-500">
            No patients have invited your email ({user?.email}) as a caregiver yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sharedPatients.map((inv) => (
              <div
                key={inv.id}
                className="p-4 rounded-xl border border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-slate-900">{inv.patientName}</p>
                    <StatusBadge status={inv.status} />
                  </div>
                  <p className="text-xs text-slate-500">{inv.patientEmail}</p>
                </div>

                {inv.status === 'pending' ? (
                  <button
                    onClick={() => handleAcceptInvite(inv)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Accept</span>
                  </button>
                ) : (
                  <button
                    onClick={() => handleViewPatient(inv)}
                    disabled={loadingPatient}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>View Progress</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Selected Patient Shared View */}
        {selectedPatientData && (
          <div className="mt-4 p-5 rounded-2xl border border-sky-200 bg-sky-50/50 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedPatientData.patient?.fullName || selectedPatientData.invite.patientName} —
                  7-Day Adherence: {selectedPatientData.stats.adherencePercentage}%
                </h3>
                <p className="text-xs text-slate-600">
                  {selectedPatientData.stats.totalTaken} taken of{' '}
                  {selectedPatientData.stats.totalScheduled} scheduled doses
                </p>
              </div>
              <button
                onClick={() => setSelectedPatientData(null)}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>

            {selectedPatientData.invite.permissions?.missedDoseAlerts !== false && (
              <div>
                <p className="text-xs font-semibold uppercase text-slate-600 mb-2">
                  Missed-Dose Alerts ({selectedPatientData.missedAlerts.length})
                </p>
                {selectedPatientData.missedAlerts.length === 0 ? (
                  <p className="text-xs text-slate-500">No missed-dose alerts recorded.</p>
                ) : (
                  <div className="space-y-1.5">
                    {selectedPatientData.missedAlerts.slice(0, 5).map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center gap-2 text-xs text-rose-700 bg-white px-3 py-2 rounded-lg border border-rose-100"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>{a.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke Caregiver Access"
        message={`Remove ${revokeTarget?.caregiverEmail} from your caregiver circle? They will immediately lose access to your adherence data.`}
        confirmLabel="Revoke Access"
        loading={submitting}
        onConfirm={handleRevoke}
        onCancel={() => setRevokeTarget(null)}
      />
    </div>
  );
}
