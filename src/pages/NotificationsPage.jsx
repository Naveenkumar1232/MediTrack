import { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Clock,
  SkipForward,
  AlertTriangle,
  PackageOpen,
  CheckCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { recordDoseAction } from '../services/doseService';
import {
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  createNotificationIfNotExists,
} from '../services/notificationService';
import { formatTime12h } from '../utils/dateUtils';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';

export default function NotificationsPage() {
  const { user, userProfile } = useAuth();
  const { notifications, dataLoading } = useData();
  const toast = useToast();
  const [busyId, setBusyId] = useState('');

  if (dataLoading) {
    return <LoadingSpinner label="Loading notifications..." />;
  }

  const handleDoseAction = async (notif, status) => {
    if (!notif.medicineId || !notif.doseDate || !notif.scheduledTime) return;
    setBusyId(notif.id);
    try {
      await recordDoseAction({
        userId: user.uid,
        medicineId: notif.medicineId,
        medicineName: notif.medicineName,
        dosage: notif.dosage,
        doseDate: notif.doseDate,
        scheduledTime: notif.scheduledTime,
        status,
        timeZone: userProfile?.timezone,
      });
      await markNotificationRead(notif.id);
      toast.success(`${notif.medicineName} marked as ${status}.`);
    } catch (err) {
      toast.error(err.message || 'Failed to record dose action.');
    } finally {
      setBusyId('');
    }
  };

  const handleSnooze = async (notif) => {
    setBusyId(notif.id);
    try {
      await markNotificationRead(notif.id);
      const snoozeId = `snooze_${notif.id}_${Date.now()}`;
      await createNotificationIfNotExists(snoozeId, {
        userId: user.uid,
        medicineId: notif.medicineId || '',
        medicineName: notif.medicineName || '',
        dosage: notif.dosage || '',
        scheduledTime: notif.scheduledTime || '',
        doseDate: notif.doseDate || '',
        title: `Snoozed: ${notif.medicineName || 'Reminder'}`,
        message: `Reminder snoozed for 15 minutes (${notif.dosage || ''}).`,
        type: 'upcoming_dose',
      });
      toast.info(`Snoozed ${notif.medicineName} for 15 minutes.`);
    } catch (err) {
      toast.error(err.message || 'Failed to snooze reminder.');
    } finally {
      setBusyId('');
    }
  };

  const getIcon = (type) => {
    switch (type) {
      case 'missed_dose':
        return <AlertTriangle className="h-5 w-5 text-rose-600" />;
      case 'low_stock':
      case 'refill':
        return <PackageOpen className="h-5 w-5 text-amber-600" />;
      case 'upcoming_dose':
        return <Clock className="h-5 w-5 text-sky-600" />;
      default:
        return <Bell className="h-5 w-5 text-teal-600" />;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Smart Notifications</h1>
          <p className="text-sm text-slate-500">
            Due doses, upcoming alerts, missed-dose warnings, and low-stock refill notices.
          </p>
        </div>
        {notifications.some((n) => !n.isRead) && (
          <button
            onClick={() => markAllNotificationsRead(notifications)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50 transition"
          >
            <CheckCheck className="h-4 w-4 text-sky-600" />
            <span>Mark All Read</span>
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="You are all caught up"
          description="Dose due alerts, missed-dose notifications, and low-stock warnings will appear here."
        />
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => {
            const isDoseNotif = Boolean(n.medicineId && n.doseDate && n.scheduledTime);
            return (
              <div
                key={n.id}
                className={`rounded-2xl border p-4 sm:p-5 transition ${
                  n.isRead
                    ? 'bg-white border-slate-100 opacity-80'
                    : 'bg-white border-sky-200 shadow-xs ring-1 ring-sky-100'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="h-10 w-10 rounded-xl bg-slate-50 flex items-center justify-center shrink-0">
                      {getIcon(n.type)}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">{n.title}</h3>
                        {!n.isRead && (
                          <span className="h-2 w-2 rounded-full bg-sky-600 inline-block" />
                        )}
                      </div>
                      <p className="text-sm text-slate-600 mt-0.5">{n.message}</p>
                      {isDoseNotif && (
                        <p className="text-xs text-slate-500 mt-1">
                          Medicine: <strong>{n.medicineName}</strong> • Dosage:{' '}
                          <strong>{n.dosage}</strong> • Scheduled:{' '}
                          <strong>{formatTime12h(n.scheduledTime)}</strong>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isDoseNotif && (
                      <>
                        <button
                          onClick={() => handleDoseAction(n, 'taken')}
                          disabled={busyId === n.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Mark as Taken</span>
                        </button>
                        <button
                          onClick={() => handleSnooze(n)}
                          disabled={busyId === n.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold transition disabled:opacity-50"
                        >
                          <Clock className="h-3.5 w-3.5" />
                          <span>Snooze</span>
                        </button>
                        <button
                          onClick={() => handleDoseAction(n, 'skipped')}
                          disabled={busyId === n.id}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition disabled:opacity-50"
                        >
                          <SkipForward className="h-3.5 w-3.5" />
                          <span>Skip</span>
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => deleteNotification(n.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                      title="Delete notification"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
