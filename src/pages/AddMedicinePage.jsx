import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pill, Plus, Trash2, CheckCircle2, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { addMedicine } from '../services/medicineService';
import { getLocalDateString, WEEKDAYS } from '../utils/dateUtils';

const CATEGORIES = ['Tablet', 'Capsule', 'Syrup', 'Injection', 'Other'];
const DOSAGE_UNITS = ['mg', 'ml', 'mcg', 'IU', 'tablet(s)', 'capsule(s)', 'drops'];
const FREQUENCIES = [
  { label: 'Once daily', times: ['08:00'] },
  { label: 'Twice daily', times: ['08:00', '20:00'] },
  { label: 'Three times daily', times: ['08:00', '14:00', '20:00'] },
  { label: 'Custom', times: ['09:00'] },
];
const FOOD_OPTIONS = ['Before food', 'After food', 'With food', 'Anytime'];

export default function AddMedicinePage() {
  const { user, userProfile } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const todayStr = getLocalDateString(new Date(), userProfile?.timezone);

  const [medicineName, setMedicineName] = useState('');
  const [category, setCategory] = useState('Tablet');
  const [dosageAmount, setDosageAmount] = useState('500');
  const [dosageUnit, setDosageUnit] = useState('mg');
  const [frequency, setFrequency] = useState('Once daily');
  const [reminderTimes, setReminderTimes] = useState(['08:00']);
  const [repeatDays, setRepeatDays] = useState([...WEEKDAYS]);
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState('');
  const [foodTiming, setFoodTiming] = useState('After food');
  const [additionalInstructions, setAdditionalInstructions] = useState('');
  const [stockQuantity, setStockQuantity] = useState('30');
  const [lowStockThreshold, setLowStockThreshold] = useState('5');
  const [doseQuantity, setDoseQuantity] = useState('1');
  const [alarmRingtone, setAlarmRingtone] = useState('default');
  const [snoozeDuration, setSnoozeDuration] = useState('5');
  const [submitting, setSubmitting] = useState(false);

  const handleFrequencyChange = (freqLabel) => {
    setFrequency(freqLabel);
    const preset = FREQUENCIES.find((f) => f.label === freqLabel);
    if (preset && freqLabel !== 'Custom') {
      setReminderTimes([...preset.times]);
    }
  };

  const updateReminderTime = (idx, value) => {
    setReminderTimes((prev) => prev.map((t, i) => (i === idx ? value : t)));
  };

  const addTimeSlot = () => {
    setReminderTimes((prev) => [...prev, '12:00']);
  };

  const removeTimeSlot = (idx) => {
    if (reminderTimes.length <= 1) return;
    setReminderTimes((prev) => prev.filter((_, i) => i !== idx));
  };

  const toggleDay = (day) => {
    setRepeatDays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day]
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!medicineName.trim()) {
      toast.error('Please enter a medicine name.');
      return;
    }
    if (!dosageAmount || Number(dosageAmount) <= 0) {
      toast.error('Please enter a valid positive dosage amount.');
      return;
    }
    if (!startDate) {
      toast.error('Please select a start date.');
      return;
    }
    if (endDate && endDate < startDate) {
      toast.error('End date cannot be earlier than start date.');
      return;
    }
    if (Number(stockQuantity) < 0 || Number(lowStockThreshold) < 0) {
      toast.error('Stock quantities cannot be negative.');
      return;
    }

    const uniqueTimes = [...new Set(reminderTimes.filter(Boolean))];
    if (uniqueTimes.length === 0) {
      toast.error('Please specify at least one reminder time.');
      return;
    }

    setSubmitting(true);
    try {
      await addMedicine(user.uid, {
        medicineName,
        category,
        dosageAmount,
        dosageUnit,
        frequency,
        reminderTimes: uniqueTimes,
        repeatDays,
        startDate,
        endDate,
        foodTiming,
        additionalInstructions,
        stockQuantity,
        lowStockThreshold,
        doseQuantity,
        alarmRingtone,
        snoozeDuration,
      });
      toast.success(`${medicineName.trim()} added with ${uniqueTimes.length} reminder(s)!`);
      navigate('/medicines');
    } catch (err) {
      toast.error(err.message || 'Failed to add medicine.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
          <h1 className="text-2xl font-bold text-slate-900">Add New Medicine</h1>
          <p className="text-sm text-slate-500">
            Register a medication, set reminder times, and initialize stock tracking.
          </p>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-3xl border border-slate-100 shadow-xs p-6 sm:p-8 space-y-6"
      >
        {/* Basic Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Medicine Name *
            </label>
            <div className="relative">
              <Pill className="h-4.5 w-4.5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={medicineName}
                onChange={(e) => setMedicineName(e.target.value)}
                placeholder="e.g. Metformin, Amoxicillin, Vitamin D3"
                required
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Medicine Category *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-sky-500 outline-none"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Food Timing</label>
            <select
              value={foodTiming}
              onChange={(e) => setFoodTiming(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-sky-500 outline-none"
            >
              {FOOD_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Dosage Amount *
            </label>
            <input
              type="number"
              step="any"
              min="0.1"
              value={dosageAmount}
              onChange={(e) => setDosageAmount(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Dosage Unit *
            </label>
            <select
              value={dosageUnit}
              onChange={(e) => setDosageUnit(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-sky-500 outline-none"
            >
              {DOSAGE_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Schedule & Reminders */}
        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Frequency</label>
              <select
                value={frequency}
                onChange={(e) => handleFrequencyChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:border-sky-500 outline-none"
              >
                {FREQUENCIES.map((f) => (
                  <option key={f.label} value={f.label}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Start Date *
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                End Date (Optional)
              </label>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 outline-none"
              />
            </div>
          </div>

          {/* Reminder times */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-slate-700">Reminder Time(s) *</label>
              <button
                type="button"
                onClick={addTimeSlot}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-700"
              >
                <Plus className="h-3.5 w-3.5" /> Add Time
              </button>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {reminderTimes.map((time, idx) => (
                <div key={idx} className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200">
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => updateReminderTime(idx, e.target.value)}
                    className="bg-transparent text-sm font-medium text-slate-800 outline-none"
                    required
                  />
                  {reminderTimes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeTimeSlot(idx)}
                      className="text-slate-400 hover:text-rose-600"
                      aria-label="Remove time"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Repeat Weekdays */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Repeat On</label>
            <button
              type="button"
              onClick={() => setRepeatDays([...WEEKDAYS])}
              className="mb-2 px-3 py-1.5 rounded-xl text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200"
            >
              Every day
            </button>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => {
                const active = repeatDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                      active
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Stock & Instructions */}
        <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Units per dose *
            </label>
            <input
              type="number"
              min="1"
              step="1"
              value={doseQuantity}
              onChange={(e) => setDoseQuantity(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Initial Stock Quantity *
            </label>
            <input
              type="number"
              min="0"
              value={stockQuantity}
              onChange={(e) => setStockQuantity(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Low-Stock Alert Threshold *
            </label>
            <input
              type="number"
              min="0"
              value={lowStockThreshold}
              onChange={(e) => setLowStockThreshold(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Alarm ringtone</label>
            <select
              value={alarmRingtone}
              onChange={(e) => setAlarmRingtone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="default">Use settings default</option>
              <option value="classic">Classic</option>
              <option value="gentle">Gentle</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Snooze duration</label>
            <select
              value={snoozeDuration}
              onChange={(e) => setSnoozeDuration(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
            >
              <option value="5">5 minutes</option>
              <option value="10">10 minutes</option>
              <option value="15">15 minutes</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">
              Additional Instructions (Optional)
            </label>
            <textarea
              rows={3}
              value={additionalInstructions}
              onChange={(e) => setAdditionalInstructions(e.target.value)}
              placeholder="e.g. Drink a full glass of water, avoid dairy within 2 hours..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:border-sky-500 outline-none resize-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/medicines')}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center gap-2 shadow-sm transition disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>{submitting ? 'Saving Medicine...' : 'Save Medicine'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
