import { useCallback, useEffect, useRef, useState } from 'react';
import { AlarmClock, Check, Clock3, SkipForward, Volume2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { recordDoseAction } from '../services/doseService';
import { getDemoData, saveDemoData } from '../services/demoDataService';
import { isDemoMode } from '../config/firebase';
import {
  getLocalDateString,
  getLocalTimeString,
  getScheduledDosesForDate,
  timeToMinutes,
} from '../utils/dateUtils';

function isQuietTime(settings, time) {
  if (!settings.quietHoursEnabled) return false;
  const current = timeToMinutes(time);
  const start = timeToMinutes(settings.quietHoursStart);
  const end = timeToMinutes(settings.quietHoursEnd);
  return start <= end ? current >= start && current < end : current >= start || current < end;
}

function announceAlarm(alarm, settings) {
  const data = getDemoData();
  const notificationId = `alarm_${alarm.occurrenceId}_${Date.now()}`;
  data.notifications.unshift({
    id: notificationId,
    notificationId,
    title: `Time to take ${alarm.medicineName}`,
    message: `${alarm.dosage} scheduled at ${alarm.scheduledTime}.`,
    createdAt: new Date().toISOString(),
    isRead: false,
  });
  saveDemoData(data);

  if (
    settings.notificationEnabled &&
    'Notification' in window &&
    Notification.permission === 'granted'
  ) {
    new Notification(`Time to take ${alarm.medicineName}`, {
      body: `${alarm.dosage} · ${alarm.scheduledTime}`,
      tag: alarm.occurrenceId,
    });
  }
}

export default function AlarmSystem() {
  const { user, userProfile } = useAuth();
  const { alarmSettings } = useData();
  const toast = useToast();
  const activeAlarm = alarmSettings?.activeAlarm || null;
  const [skipReason, setSkipReason] = useState('');
  const [now, setNow] = useState(0);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const audioContextRef = useRef(null);
  const soundIntervalRef = useRef(null);

  useEffect(() => {
    if (!isDemoMode || !user) return undefined;

    const checkSchedule = () => {
      const current = new Date();
      const data = getDemoData();
      const settings = data.alarmSettings;
      setNow(current.getTime());

      if (!settings.alarmsEnabled || settings.activeAlarm) return;

      const dueSnoozeIndex = settings.snoozes.findIndex(
        (snooze) => new Date(snooze.dueAt).getTime() <= current.getTime()
      );
      if (dueSnoozeIndex !== -1) {
        const [snooze] = settings.snoozes.splice(dueSnoozeIndex, 1);
        const nextAlarm = { ...snooze.alarm, triggeredAt: current.toISOString(), isSnooze: true };
        settings.activeAlarm = nextAlarm;
        saveDemoData(data);
        if (!isQuietTime(settings, getLocalTimeString(current, userProfile?.timezone))) {
          announceAlarm(nextAlarm, settings);
        }
        return;
      }

      const timezone = userProfile?.timezone;
      const today = getLocalDateString(current, timezone);
      const currentTime = getLocalTimeString(current, timezone);
      const slots = getScheduledDosesForDate({
        dateStr: today,
        medicines: data.medicines,
        reminders: data.reminders,
        doseRecords: data.doseRecords,
        todayStr: today,
        nowTimeStr: currentTime,
      });
      const dueSlot = slots.find((slot) => {
        if (slot.status !== 'upcoming') return false;
        const minutesLate = timeToMinutes(currentTime) - timeToMinutes(slot.scheduledTime);
        const occurrenceId = `${slot.medicineId}_${today}_${slot.scheduledTime}`;
        return (
          minutesLate >= 0 &&
          minutesLate <= 30 &&
          !settings.firedAlarms.includes(occurrenceId)
        );
      });
      if (!dueSlot) return;

      const occurrenceId = `${dueSlot.medicineId}_${today}_${dueSlot.scheduledTime}`;
      const nextAlarm = {
        occurrenceId,
        medicineId: dueSlot.medicineId,
        medicineName: dueSlot.medicineName,
        dosage: dueSlot.dosage,
        doseDate: today,
        scheduledTime: dueSlot.scheduledTime,
        triggeredAt: current.toISOString(),
        alarmRingtone: data.medicines.find((medicine) => medicine.id === dueSlot.medicineId)?.alarmRingtone,
        snoozeDuration:
          data.medicines.find((medicine) => medicine.id === dueSlot.medicineId)?.snoozeDuration ||
          settings.snoozeDuration,
      };
      settings.activeAlarm = nextAlarm;
      settings.firedAlarms.push(occurrenceId);
      saveDemoData(data);
      if (!isQuietTime(settings, currentTime)) announceAlarm(nextAlarm, settings);
    };

    checkSchedule();
    const timerId = window.setInterval(checkSchedule, 1000);
    return () => window.clearInterval(timerId);
  }, [user, userProfile?.timezone]);

  const stopSound = useCallback(() => {
    if (soundIntervalRef.current) {
      window.clearInterval(soundIntervalRef.current);
      soundIntervalRef.current = null;
    }
  }, []);

  const playTone = useCallback(() => {
    const context = audioContextRef.current;
    if (!context || context.state !== 'running') return;
    const settings = getDemoData().alarmSettings;
    const frequencyByRingtone = { classic: 880, gentle: 660, urgent: 1046 };
    const ringtone =
      activeAlarm?.alarmRingtone && activeAlarm.alarmRingtone !== 'default'
        ? activeAlarm.alarmRingtone
        : settings.ringtone;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequencyByRingtone[ringtone] || 880;
    gain.gain.setValueAtTime(Math.max(0, Math.min(1, settings.volume)), context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.35);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.35);
  }, [activeAlarm]);

  const quietNow =
    alarmSettings && isQuietTime(alarmSettings, getLocalTimeString(new Date(now), userProfile?.timezone));

  useEffect(() => {
    stopSound();
    if (
      !activeAlarm ||
      !alarmSettings?.soundEnabled ||
      quietNow ||
      !audioEnabled
    ) return undefined;
    playTone();
    soundIntervalRef.current = window.setInterval(playTone, 900);
    return stopSound;
  }, [activeAlarm, alarmSettings?.soundEnabled, alarmSettings?.volume, alarmSettings?.ringtone, quietNow, audioEnabled, playTone, stopSound]);

  useEffect(() => () => {
    stopSound();
    audioContextRef.current?.close();
  }, [stopSound]);

  const enableAlarmAudio = async () => {
    if (alarmSettings?.soundEnabled === false) {
      toast.warning('Turn on alarm sound in Settings first.');
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) {
      toast.error('Web Audio is not supported by this browser.');
      return;
    }
    if (!audioContextRef.current) audioContextRef.current = new AudioContext();
    await audioContextRef.current.resume();
    setAudioEnabled(true);
    if (!activeAlarm) playTone();
  };

  const clearActiveAlarm = (settings) => {
    const data = getDemoData();
    data.alarmSettings = { ...settings, activeAlarm: null };
    saveDemoData(data);
    setSkipReason('');
  };

  const handleDoseAction = async (status, snoozeMinutes) => {
    if (!activeAlarm) return;
    stopSound();

    if (snoozeMinutes) {
      const data = getDemoData();
      const settings = data.alarmSettings;
      const dueAt = new Date(Date.now() + snoozeMinutes * 60_000).toISOString();
      settings.snoozes = settings.snoozes.filter(
        (snooze) => snooze.alarm.occurrenceId !== activeAlarm.occurrenceId
      );
      settings.snoozes.push({ alarm: activeAlarm, dueAt });
      settings.activeAlarm = null;
      saveDemoData(data);
      toast.success(`Snoozed for ${snoozeMinutes} minutes.`);
      return;
    }

    try {
      await recordDoseAction({
        userId: user.uid,
        medicineId: activeAlarm.medicineId,
        medicineName: activeAlarm.medicineName,
        dosage: activeAlarm.dosage,
        doseDate: activeAlarm.doseDate,
        scheduledTime: activeAlarm.scheduledTime,
        status,
        notes: status === 'skipped' ? skipReason.trim() : '',
        timeZone: userProfile?.timezone,
      });
      const settings = getDemoData().alarmSettings;
      clearActiveAlarm(settings);
      toast.success(
        status === 'taken'
          ? `${activeAlarm.medicineName} marked as taken.`
          : `${activeAlarm.medicineName} dose skipped.`
      );
    } catch (error) {
      toast.error(error.message || 'Could not update this dose.');
    }
  };

  if (!isDemoMode || !user) return null;
  if (!activeAlarm) {
    if (audioEnabled) return null;
    return (
      <button
        type="button"
        onClick={enableAlarmAudio}
        className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 rounded-full bg-sky-700 px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-sky-800"
      >
        <Volume2 className="h-4 w-4" /> Enable alarm sound
      </button>
    );
  }
  const currentSettings = alarmSettings || getDemoData().alarmSettings;
  const dateLabel = new Date(`${activeAlarm.doseDate}T00:00:00`).toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const snoozeRemaining = currentSettings.snoozes.find(
    (snooze) => snooze.alarm.occurrenceId === activeAlarm.occurrenceId
  );
  const countdown = snoozeRemaining
    ? Math.max(0, Math.ceil((new Date(snoozeRemaining.dueAt).getTime() - now) / 1000))
    : null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="medicine-alarm-title"
        className="w-full max-w-md rounded-3xl border border-sky-100 bg-white p-6 text-center shadow-2xl sm:p-8"
      >
        <div className="alarm-ring mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-sky-50 text-sky-600">
          <AlarmClock className="h-14 w-14" />
        </div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-600">Medicine time</p>
        <h2 id="medicine-alarm-title" className="mt-2 text-2xl font-bold text-slate-900">
          {activeAlarm.medicineName}
        </h2>
        <p className="mt-1 text-slate-600">{activeAlarm.dosage}</p>
        <div className="mt-4 flex items-center justify-center gap-4 text-sm text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className="h-4 w-4" /> {activeAlarm.scheduledTime}
          </span>
          <span>{dateLabel}</span>
        </div>
        {countdown !== null && (
          <p className="mt-3 text-sm font-semibold text-amber-700">
            Snoozed · {Math.floor(countdown / 60)}:{String(countdown % 60).padStart(2, '0')}
          </p>
        )}

        <button
          type="button"
          onClick={enableAlarmAudio}
          className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          <Volume2 className="h-4 w-4" /> Enable alarm sound
        </button>

        <label className="mt-5 block text-left text-xs font-medium text-slate-600">
          Optional skip reason
          <input
            value={skipReason}
            onChange={(event) => setSkipReason(event.target.value)}
            placeholder="Add a note (optional)"
            className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-sky-500"
          />
        </label>

        <div className="mt-5 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleDoseAction('taken')}
            className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700"
          >
            <Check className="h-4 w-4" /> TAKEN
          </button>
          <button
            type="button"
            onClick={() => handleDoseAction('snoozed', 5)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
          >
            <Clock3 className="h-4 w-4" /> SNOOZE 5 MIN
          </button>
          <button
            type="button"
            onClick={() => handleDoseAction('snoozed', 10)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
          >
            <Clock3 className="h-4 w-4" /> SNOOZE 10 MIN
          </button>
          {[5, 10].includes(Number(activeAlarm.snoozeDuration)) ? null : (
            <button
              type="button"
              onClick={() => handleDoseAction('snoozed', Number(activeAlarm.snoozeDuration))}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
            >
              <Clock3 className="h-4 w-4" /> SNOOZE {activeAlarm.snoozeDuration} MIN
            </button>
          )}
          <button
            type="button"
            onClick={() => handleDoseAction('skipped')}
            className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            <SkipForward className="h-4 w-4" /> SKIP
          </button>
        </div>
      </section>
    </div>
  );
}
