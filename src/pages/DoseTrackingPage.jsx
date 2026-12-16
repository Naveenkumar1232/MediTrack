import { useMemo, useState } from 'react';
import { ClipboardCheck, CheckCircle2, XCircle, SkipForward } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { recordDoseAction } from '../services/doseService';
import {
  formatDisplayDate,
  formatTime12h,
  getLocalDateString,
  getLocalTimeString,
  getScheduledDosesForDate,
} from '../utils/dateUtils';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';

export default function DoseTrackingPage() {
  const { user, userProfile } = useAuth();
  const { medicines, reminders, doseRecords, dataLoading } = useData();
  const toast = useToast();

  const tz = userProfile?.timezone;
  const todayStr = getLocalDateString(new Date(), tz);
  const nowTimeStr = getLocalTimeString(new Date(), tz);

  const [filterDate, setFilterDate] = useState(todayStr);
  const [filterMed, setFilterMed] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [busyKey, setBusyKey] = useState('');

  const combinedRows = useMemo(() => {
    const slotsForDate = filterDate
      ? getScheduledDosesForDate({
          dateStr: filterDate,
          medicines,
          reminders,
          doseRecords,
          todayStr,
          nowTimeStr,
        })
      : doseRecords.map((r) => ({
          key: r.id,
          medicineId: r.medicineId,
          medicineName: r.medicineName,
          dosage: r.dosage,
          doseDate: r.doseDate,
          scheduledTime: r.scheduledTime,
          actualTakenTime: r.actualTakenTime,
          status: r.status,
        }));

    return slotsForDate.filter((row) => {
      const matchMed = filterMed === 'all' || row.medicineId === filterMed;
      const matchStatus = filterStatus === 'all' || row.status === filterStatus;
      return matchMed && matchStatus;
    });
  }, [filterDate, filterMed, filterStatus, medicines, reminders, doseRecords, todayStr, nowTimeStr]);

  if (dataLoading) {
    return <LoadingSpinner label="Loading dose tracking..." />;
  }

  const handleAction = async (row, status) => {
    setBusyKey(row.key);
    try {
      await recordDoseAction({
        userId: user.uid,
        medicineId: row.medicineId,
        medicineName: row.medicineName,
        dosage: row.dosage,
        doseDate: row.doseDate,
        scheduledTime: row.scheduledTime,
        status,
        timeZone: tz,
      });
      toast.success(`Recorded ${row.medicineName} as ${status}.`);
    } catch (err) {
      toast.error(err.message || 'Could not update dose record.');
    } finally {
      setBusyKey('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dose Tracking</h1>
        <p className="text-sm text-slate-500">
          Log taken, missed, or skipped doses and review your complete dose history.
        </p>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Date</label>
          <div className="flex gap-2">
            <input
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
            />
            {filterDate && (
              <button
                type="button"
                onClick={() => setFilterDate('')}
                className="px-2.5 py-2 rounded-xl bg-slate-100 text-xs font-medium text-slate-600 hover:bg-slate-200"
              >
                All
              </button>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Medicine</label>
          <select
            value={filterMed}
            onChange={(e) => setFilterMed(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white outline-none focus:border-sky-500"
          >
            <option value="all">All Medicines</option>
            {medicines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.medicineName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">Status</label>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white outline-none focus:border-sky-500"
          >
            <option value="all">All Statuses</option>
            <option value="taken">Taken</option>
            <option value="missed">Missed</option>
            <option value="skipped">Skipped</option>
            <option value="upcoming">Upcoming</option>
          </select>
        </div>

        <div className="flex items-end">
          <button
            type="button"
            onClick={() => {
              setFilterDate(todayStr);
              setFilterMed('all');
              setFilterStatus('all');
            }}
            className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium transition"
          >
            Reset to Today
          </button>
        </div>
      </div>

      {/* Table */}
      {combinedRows.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No dose records found"
          description="Try changing your date, medicine, or status filters."
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-100 text-xs font-semibold text-slate-500 uppercase">
                  <th className="py-3.5 px-4">Medicine</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Scheduled</th>
                  <th className="py-3.5 px-4">Actual Taken</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {combinedRows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900">{row.medicineName}</p>
                      <p className="text-xs text-slate-500">{row.dosage}</p>
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      {formatDisplayDate(row.doseDate)}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      {formatTime12h(row.scheduledTime)}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600">
                      {row.actualTakenTime ? formatTime12h(row.actualTakenTime) : '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handleAction(row, 'taken')}
                          disabled={busyKey === row.key || row.status === 'taken'}
                          className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 disabled:opacity-40"
                          title="Mark as Taken"
                        >
                          <CheckCircle2 className="h-4.5 w-4.5" />
                        </button>
                        <button
                          onClick={() => handleAction(row, 'skipped')}
                          disabled={busyKey === row.key || row.status === 'skipped'}
                          className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 disabled:opacity-40"
                          title="Mark as Skipped"
                        >
                          <SkipForward className="h-4.5 w-4.5" />
                        </button>
                        <button
                          onClick={() => handleAction(row, 'missed')}
                          disabled={busyKey === row.key || row.status === 'missed'}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                          title="Mark as Missed"
                        >
                          <XCircle className="h-4.5 w-4.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
