import { useEffect, useState } from 'react';
import { BellRing, Volume2 } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import {
  DEFAULT_ALARM_SETTINGS,
  DEMO_DATA_EVENT,
  getDemoData,
  saveAlarmSettings,
} from '../services/demoDataService';

export default function AlarmSettingsPanel() {
  const toast = useToast();
  const [settings, setSettings] = useState(() => getDemoData().alarmSettings);
  const [permission, setPermission] = useState(
    'Notification' in window ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    const syncSettings = () => setSettings(getDemoData().alarmSettings);
    window.addEventListener(DEMO_DATA_EVENT, syncSettings);
    return () => window.removeEventListener(DEMO_DATA_EVENT, syncSettings);
  }, []);

  const updateSettings = (updates) => {
    const next = { ...DEFAULT_ALARM_SETTINGS, ...settings, ...updates };
    setSettings(next);
    saveAlarmSettings(next);
  };

  const requestPermission = async () => {
    if (!('Notification' in window)) {
      toast.error('Browser notifications are not supported here.');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        updateSettings({ notificationEnabled: true });
        toast.success('Browser notifications enabled.');
      } else {
        toast.warning('Notification permission was not granted.');
      }
    } catch (error) {
      toast.error(error.message || 'Could not request notification permission.');
    }
  };

  const toggle = (label, key) => (
    <label className="flex items-center justify-between gap-4 text-sm text-slate-700">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={Boolean(settings[key])}
        onChange={(event) => updateSettings({ [key]: event.target.checked })}
        className="h-4 w-4 accent-sky-600"
      />
    </label>
  );

  return (
    <section className="rounded-2xl border border-slate-100 bg-white p-6 shadow-xs">
      <div className="mb-5 flex items-center gap-2">
        <BellRing className="h-5 w-5 text-sky-600" />
        <div>
          <h2 className="text-base font-bold text-slate-900">Medicine Alarm Settings</h2>
          <p className="text-xs text-slate-500">Saved on this device.</p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-4 rounded-xl bg-slate-50 p-4">
          {toggle('Enable medicine alarms', 'alarmsEnabled')}
          {toggle('Alarm sound', 'soundEnabled')}
          {toggle('Browser notifications', 'notificationEnabled')}
          {toggle('Quiet hours', 'quietHoursEnabled')}
        </div>
        <div className="space-y-4">
          <label className="block text-sm font-medium text-slate-700">
            Ringtone
            <select
              value={settings.ringtone}
              onChange={(event) => updateSettings({ ringtone: event.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
            >
              <option value="classic">Classic</option>
              <option value="gentle">Gentle</option>
              <option value="urgent">Urgent</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            <span className="flex items-center gap-2">
              <Volume2 className="h-4 w-4" /> Volume · {Math.round(settings.volume * 100)}%
            </span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={settings.volume}
              onChange={(event) => updateSettings({ volume: Number(event.target.value) })}
              className="mt-2 w-full accent-sky-600"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Default snooze
            <select
              value={settings.snoozeDuration}
              onChange={(event) => updateSettings({ snoozeDuration: Number(event.target.value) })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5"
            >
              <option value="5">5 minutes</option>
              <option value="10">10 minutes</option>
              <option value="15">15 minutes</option>
            </select>
          </label>
        </div>
      </div>

      {settings.quietHoursEnabled && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="text-sm font-medium text-slate-700">
            Quiet hours start
            <input
              type="time"
              value={settings.quietHoursStart}
              onChange={(event) => updateSettings({ quietHoursStart: event.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5"
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Quiet hours end
            <input
              type="time"
              value={settings.quietHoursEnd}
              onChange={(event) => updateSettings({ quietHoursEnd: event.target.value })}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5"
            />
          </label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-4">
        <p className="text-sm text-slate-600">
          Browser notification permission: <span className="font-semibold capitalize">{permission}</span>
        </p>
        <button
          type="button"
          onClick={requestPermission}
          className="rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700"
        >
          Enable browser notifications
        </button>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        Daily or weekday repeats are configured on each medicine when you add it.
      </p>
    </section>
  );
}
