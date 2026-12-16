import { useMemo, useState } from 'react';
import {
  CalendarClock,
  Plus,
  Edit3,
  Trash2,
  BellRing,
  X,
  Info,
  Power,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { addReminder, updateReminder, deleteReminder } from '../services/reminderService';
import { enableWebPushNotifications } from '../services/notificationService';
import {
  WEEKDAYS,
  addDays,
  formatDisplayDate,
  formatTime12h,
  getLocalDateString,
  getLocalTimeString,
  getScheduledDosesForDate,
} from '../utils/dateUtils';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import ConfirmDialog from '../components/ConfirmDialog';

export default function ReminderSchedulePage() {
  const { user, userProfile } = useAuth();
  const { medicines, reminders, doseRecords, dataLoading } = useData();
  const toast = useToast();

  const tz = userProfile?.timezone;
  const todayStr = getLocalDateString(new Date(), tz);
  const nowTimeStr = getLocalTimeString(new Date(), tz);

  const [viewMode, setViewMode] = useState('daily'); // 'daily' | 'weekly' | 'monthly'
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingRem, setEditingRem] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);

  // New reminder form
  const [newMedId, setNewMedId] = useState('');
  const [newTime, setNewTime] = useState('09:00');
  const [newDays, setNewDays] = useState([...WEEKDAYS]);

  const activeMedicines = medicines.filter((m) => m.status === 'active');

  const dailySlots = useMemo(
    () =>
      getScheduledDosesForDate({
        dateStr: selectedDate,
        medicines,
        reminders,
        doseRecords,
        todayStr,
        nowTimeStr,
      }),
    [selectedDate, medicines, reminders, doseRecords, todayStr, nowTimeStr]
  );

  const weeklyGrid = useMemo(() => {
    const days = [];
    for (let i = 0; i < 7; i++) {
      const dStr = addDays(todayStr, i);
      const slots = getScheduledDosesForDate({
        dateStr: dStr,
        medicines,
        reminders,
        doseRecords,
        todayStr,
        nowTimeStr,
      });
      days.push({ dateStr: dStr, slots });
    }
    return days;
  }, [todayStr, nowTimeStr, medicines, reminders, doseRecords]);

  const monthlyGrid = useMemo(() => {
    const [y, m] = selectedDate.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const list = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const slots = getScheduledDosesForDate({
        dateStr: dStr,
        medicines,
        reminders,
        doseRecords,
        todayStr,
        nowTimeStr,
      });
      list.push({ day: d, dateStr: dStr, count: slots.length, slots });
    }
    return list;
  }, [selectedDate, medicines, reminders, doseRecords, todayStr, nowTimeStr]);

  if (dataLoading) {
    return <LoadingSpinner label="Loading reminder schedule..." />;
  }

  const handleEnablePush = async () => {
    try {
      const res = await enableWebPushNotifications(user.uid);
      if (res.configured) {
        toast.success('Push notifications enabled for background reminders!');
      } else {
        toast.warning(res.message);
      }
    } catch (err) {
      toast.error(err.message || 'Could not enable push notifications.');
    }
  };

  const handleCreateReminder = async (e) => {
    e.preventDefault();
    const med = medicines.find((m) => m.id === newMedId);
    if (!med) {
      toast.error('Please select a medicine.');
      return;
    }
    setSaving(true);
    try {
      await addReminder(user.uid, {
        medicineId: med.id,
        medicineName: med.medicineName,
        dosage: med.dosage,
        reminderTime: newTime,
        repeatDays: newDays,
      });
      toast.success('Reminder added.');
      setShowAddModal(false);
    } catch (err) {
      toast.error(err.message || 'Failed to add reminder.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateReminder = async (e) => {
    e.preventDefault();
    if (!editingRem) return;
    setSaving(true);
    try {
      await updateReminder(editingRem.id, {
        reminderTime: editingRem.reminderTime,
        repeatDays: editingRem.repeatDays,
      });
      toast.success('Reminder updated.');
      setEditingRem(null);
    } catch (err) {
      toast.error(err.message || 'Failed to update reminder.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (rem) => {
    try {
      await updateReminder(rem.id, { isActive: rem.isActive === false });
      toast.info(rem.isActive === false ? 'Reminder activated.' : 'Reminder paused.');
    } catch (err) {
      toast.error(err.message || 'Failed to toggle reminder.');
    }
  };

  const handleDeleteReminder = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteReminder(deleteTarget.id);
      toast.success('Reminder deleted.');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.message || 'Failed to delete reminder.');
    } finally {
      setSaving(false);
    }
  };

  const toggleDayInList = (days, day, setter) => {
    if (days.includes(day)) {
      if (days.length > 1) setter(days.filter((d) => d !== day));
    } else {
      setter([...days, day]);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reminder Schedule</h1>
          <p className="text-sm text-slate-500">
            View daily, weekly, and monthly medication schedules and manage reminder times.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleEnablePush}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-sky-200 bg-sky-50 text-sky-700 text-xs font-semibold hover:bg-sky-100 transition"
          >
            <BellRing className="h-4 w-4" />
            <span>Enable Push Alerts</span>
          </button>
          <button
            onClick={() => {
              setNewMedId(activeMedicines[0]?.id || '');
              setShowAddModal(true);
            }}
            disabled={activeMedicines.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold shadow-xs transition disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>Add Reminder</span>
          </button>
        </div>
      </div>

      {/* Infrastructure transparency banner */}
      <div className="rounded-2xl bg-sky-50 border border-sky-100 p-4 flex items-start gap-3 text-xs text-sky-900">
        <Info className="h-4.5 w-4.5 text-sky-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">How Background Reminders Work</p>
          <p className="mt-0.5 text-sky-800">
            In-app reminders update automatically while MediTrack is open. Background push
            notifications when the browser is closed require deploying the included{' '}
            <code className="font-mono">functions/index.js</code> Cloud Function (Blaze plan) and
            configuring <code className="font-mono">VITE_FIREBASE_VAPID_KEY</code> in{' '}
            <code className="font-mono">.env</code>.
          </p>
        </div>
      </div>

      {/* View Switcher & Date Picker */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-100 shadow-xs">
        <div className="flex rounded-xl bg-slate-100 p-1 w-fit">
          {['daily', 'weekly', 'monthly'].map((mode) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                viewMode === mode
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-500">Reference Date:</label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-sky-500"
          />
        </div>
      </div>

      {/* Calendar Views */}
      {viewMode === 'daily' && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-6">
          <h2 className="text-base font-bold text-slate-900 mb-4">
            Schedule for {formatDisplayDate(selectedDate)}
          </h2>
          {dailySlots.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No doses scheduled for this date"
              description="Select another date or add a reminder for an active medicine."
            />
          ) : (
            <div className="space-y-3">
              {dailySlots.map((slot) => (
                <div
                  key={slot.key}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-slate-100 bg-slate-50/70"
                >
                  <div className="flex items-center gap-4">
                    <div className="px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold min-w-[78px] text-center">
                      {formatTime12h(slot.scheduledTime)}
                    </div>
                    <div>
                      <p className="text-sm font-bold text-slate-900">{slot.medicineName}</p>
                      <p className="text-xs text-slate-500">
                        {slot.dosage} • {slot.instructions || slot.category}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={slot.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {viewMode === 'weekly' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-7 gap-3">
          {weeklyGrid.map((day) => (
            <div
              key={day.dateStr}
              className={`bg-white rounded-2xl border p-4 shadow-xs ${
                day.dateStr === todayStr ? 'border-sky-400 ring-2 ring-sky-100' : 'border-slate-100'
              }`}
            >
              <p className="text-xs font-bold text-slate-900">{formatDisplayDate(day.dateStr)}</p>
              <p className="text-[11px] text-slate-500 mb-3">{day.slots.length} dose(s)</p>
              <div className="space-y-2">
                {day.slots.map((s) => (
                  <div key={s.key} className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <p className="text-xs font-semibold text-slate-800 truncate">
                      {s.medicineName}
                    </p>
                    <p className="text-[11px] text-slate-500">{formatTime12h(s.scheduledTime)}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {viewMode === 'monthly' && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-6">
          <h2 className="text-base font-bold text-slate-900 mb-4">
            Monthly Overview ({selectedDate.slice(0, 7)})
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
            {monthlyGrid.map((cell) => (
              <button
                key={cell.dateStr}
                onClick={() => {
                  setSelectedDate(cell.dateStr);
                  setViewMode('daily');
                }}
                className={`p-3 rounded-xl border text-left transition hover:border-sky-400 ${
                  cell.dateStr === todayStr
                    ? 'bg-sky-50 border-sky-300'
                    : 'bg-slate-50/50 border-slate-100'
                }`}
              >
                <span className="text-xs font-bold text-slate-900 block">Day {cell.day}</span>
                <span className="text-[11px] text-teal-700 font-medium mt-1 block">
                  {cell.count} scheduled
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Configured Reminders List */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs p-6">
        <h2 className="text-base font-bold text-slate-900 mb-4">Configured Reminder Rules</h2>
        {reminders.length === 0 ? (
          <p className="text-sm text-slate-500">No reminder rules configured yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {reminders.map((rem) => (
              <div
                key={rem.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-slate-900">{rem.medicineName}</p>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                        rem.isActive !== false
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {rem.isActive !== false ? 'Active' : 'Paused'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formatTime12h(rem.reminderTime)} • {rem.dosage} • Days:{' '}
                    {(rem.repeatDays || WEEKDAYS).join(', ')}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggleActive(rem)}
                    className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition"
                    title={rem.isActive !== false ? 'Pause reminder' : 'Activate reminder'}
                  >
                    <Power className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() =>
                      setEditingRem({
                        ...rem,
                        repeatDays: rem.repeatDays?.length ? rem.repeatDays : [...WEEKDAYS],
                      })
                    }
                    className="p-2 rounded-lg text-sky-600 hover:bg-sky-50 transition"
                    title="Edit reminder"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setDeleteTarget(rem)}
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 transition"
                    title="Delete reminder"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Reminder Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleCreateReminder}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">New Reminder</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Medicine</label>
              <select
                value={newMedId}
                onChange={(e) => setNewMedId(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
              >
                {activeMedicines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.medicineName} ({m.dosage})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Time</label>
              <input
                type="time"
                value={newTime}
                onChange={(e) => setNewTime(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Repeat Days</label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDayInList(newDays, day, setNewDays)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                      newDays.includes(day)
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-xl text-sm bg-slate-100 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Create Reminder'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Reminder Modal */}
      {editingRem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleUpdateReminder}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Edit Reminder ({editingRem.medicineName})
              </h3>
              <button
                type="button"
                onClick={() => setEditingRem(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Time</label>
              <input
                type="time"
                value={editingRem.reminderTime}
                onChange={(e) =>
                  setEditingRem({ ...editingRem, reminderTime: e.target.value })
                }
                required
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Repeat Days</label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() =>
                      toggleDayInList(editingRem.repeatDays, day, (updated) =>
                        setEditingRem({ ...editingRem, repeatDays: updated })
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                      editingRem.repeatDays.includes(day)
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingRem(null)}
                className="px-4 py-2 rounded-xl text-sm bg-slate-100 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Reminder"
        message={`Remove the ${formatTime12h(deleteTarget?.reminderTime)} reminder for ${deleteTarget?.medicineName}?`}
        confirmLabel="Delete"
        loading={saving}
        onConfirm={handleDeleteReminder}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
