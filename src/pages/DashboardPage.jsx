import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Pill,
  CalendarCheck,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  PlusCircle,
  ArrowRight,
  Clock,
  Activity,
  Bell,
  Bot,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useToast } from '../context/ToastContext';
import { recordDoseAction } from '../services/doseService';
import { calculateAdherenceStats } from '../utils/adherenceUtils';
import {
  formatTime12h,
  getLocalDateString,
  getLocalTimeString,
  getScheduledDosesForDate,
} from '../utils/dateUtils';
import LoadingSpinner from '../components/LoadingSpinner';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';

export default function DashboardPage() {
  const { user, userProfile } = useAuth();
  const { medicines, reminders, doseRecords, stockHistory, dataLoading, alarmSettings, unreadCount } = useData();
  const toast = useToast();
  const [busyKey, setBusyKey] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const tz = userProfile?.timezone;
  const currentDate = new Date(now);
  const todayStr = getLocalDateString(currentDate, tz);
  const nowTimeStr = getLocalTimeString(currentDate, tz);

  const todaySlots = getScheduledDosesForDate({
    dateStr: todayStr,
    medicines,
    reminders,
    doseRecords,
    todayStr,
    nowTimeStr,
  });

  const weeklyStats = useMemo(
    () =>
      calculateAdherenceStats({
        medicines,
        reminders,
        doseRecords,
        days: 7,
        timeZone: tz,
      }),
    [medicines, reminders, doseRecords, tz]
  );

  if (dataLoading) {
    return <LoadingSpinner label="Loading your health dashboard..." />;
  }

  const takenToday = todaySlots.filter((s) => s.status === 'taken').length;
  const missedToday = todaySlots.filter((s) => s.status === 'missed').length;
  const upcomingToday = todaySlots.filter((s) => s.status === 'upcoming');
  const elapsedToday = todaySlots.filter((s) => s.status !== 'upcoming').length;
  const dailyAdherence = elapsedToday > 0 ? Math.round((takenToday / elapsedToday) * 100) : 100;
  const nextAlarmCandidates = [
    ...upcomingToday
      .filter((slot) => slot.scheduledTime > nowTimeStr)
      .map((slot) => ({
        medicineName: slot.medicineName,
        dosage: slot.dosage,
        at: new Date(`${todayStr}T${slot.scheduledTime}:00`).getTime(),
        scheduledTime: slot.scheduledTime,
      })),
    ...(alarmSettings?.snoozes || []).map((snooze) => ({
      medicineName: snooze.alarm.medicineName,
      dosage: snooze.alarm.dosage,
      at: new Date(snooze.dueAt).getTime(),
      scheduledTime: new Date(snooze.dueAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    })),
  ].filter((alarm) => alarm.at > now).sort((a, b) => a.at - b.at);
  const nextAlarm = alarmSettings?.activeAlarm
    ? {
        medicineName: alarmSettings.activeAlarm.medicineName,
        dosage: alarmSettings.activeAlarm.dosage,
        at: now,
        scheduledTime: alarmSettings.activeAlarm.scheduledTime,
      }
    : nextAlarmCandidates[0];
  const countdownSeconds = nextAlarm ? Math.max(0, Math.floor((nextAlarm.at - now) / 1000)) : 0;
  const countdownLabel = `${Math.floor(countdownSeconds / 3600)}:${String(
    Math.floor((countdownSeconds % 3600) / 60)
  ).padStart(2, '0')}:${String(countdownSeconds % 60).padStart(2, '0')}`;

  const recentActivity = [
    ...doseRecords.slice(0, 5).map((r) => ({
      id: `dose_${r.id}`,
      title: `${r.medicineName || 'Medicine'} marked as ${r.status}`,
      subtitle: `${r.doseDate} at ${formatTime12h(r.scheduledTime)}`,
      status: r.status,
    })),
    ...stockHistory.slice(0, 3).map((s) => ({
      id: `stock_${s.id}`,
      title: `${s.medicineName}: ${s.quantityChanged > 0 ? '+' : ''}${s.quantityChanged} units`,
      subtitle: s.reason,
      status: s.quantityChanged > 0 ? 'active' : 'upcoming',
    })),
  ].slice(0, 6);

  const handleQuickAction = async (slot, status) => {
    setBusyKey(slot.key);
    try {
      await recordDoseAction({
        userId: user.uid,
        medicineId: slot.medicineId,
        medicineName: slot.medicineName,
        dosage: slot.dosage,
        doseDate: slot.doseDate,
        scheduledTime: slot.scheduledTime,
        status,
        timeZone: tz,
      });
      toast.success(`${slot.medicineName} marked as ${status}.`);
    } catch (err) {
      toast.error(err.message || 'Could not update dose.');
    } finally {
      setBusyKey('');
    }
  };

  const firstName = (userProfile?.fullName || user?.displayName || 'there').split(' ')[0];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-gradient-to-r from-sky-600 to-teal-500 rounded-3xl p-6 sm:p-8 text-white shadow-md">
        <div>
          <p className="text-sky-100 text-sm font-medium">
            {currentDate.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
            })}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold mt-1">Welcome back, {firstName}</h1>
          <p className="text-sky-50 text-sm mt-1">
            {todaySlots.length > 0
              ? `You have ${todaySlots.length} scheduled doses today (${takenToday} taken).`
              : 'No doses scheduled for today. Add a medicine to get started.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/add-medicine"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-sky-700 font-semibold text-sm shadow-xs hover:bg-sky-50 transition"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Quick Add Medicine</span>
          </Link>
          <Link
            to="/medicines"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-medium text-sm border border-white/25 transition"
          >
            <span>View Medicines</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/assistant"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900/20 hover:bg-slate-900/30 text-white font-semibold text-sm border border-white/25 transition"
          >
            <Bot className="h-4 w-4" />
            <span>AI Medicine Assistant</span>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Medicines
            </span>
            <div className="h-9 w-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Pill className="h-5 w-5" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-3">{medicines.length}</p>
          <p className="text-xs text-slate-500 mt-1">
            {medicines.filter((m) => m.status === 'active').length} active prescriptions
          </p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Today&apos;s Doses
            </span>
            <div className="h-9 w-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
              <CalendarCheck className="h-5 w-5" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-3">{todaySlots.length}</p>
          <p className="text-xs text-slate-500 mt-1">{upcomingToday.length} upcoming</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Taken Today
            </span>
            <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-3">{takenToday}</p>
          <p className="text-xs text-emerald-600 mt-1">Logged in real time</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Missed Today
            </span>
            <div className="h-9 w-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle className="h-5 w-5" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-3">{missedToday}</p>
          <p className="text-xs text-slate-500 mt-1">Past grace window</p>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Daily Adherence
            </span>
            <div className="h-9 w-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <TrendingUp className="h-5 w-5" />
            </div>
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-3">
            {elapsedToday > 0 ? `${dailyAdherence}%` : '—'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {elapsedToday > 0 ? `${takenToday} of ${elapsedToday} elapsed` : 'No elapsed doses yet'}
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-sky-100 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-sky-700">
              Upcoming Medicine Alarms
            </p>
            {nextAlarm ? (
              <>
                <h2 className="mt-2 text-lg font-bold text-slate-900">{nextAlarm.medicineName}</h2>
                <p className="mt-0.5 text-sm text-slate-500">
                  {nextAlarm.dosage} · {nextAlarm.scheduledTime}
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-slate-500">No upcoming alarms scheduled today.</p>
            )}
          </div>
          <div className="rounded-xl bg-sky-50 px-4 py-3 text-right">
            <p className="text-xs font-medium text-sky-700">Next alarm in</p>
            <p className="mt-1 font-mono text-xl font-bold text-sky-900">
              {nextAlarm ? countdownLabel : '--:--:--'}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-sm">
          <span className="text-slate-600">
            Alarm status:{' '}
            <strong className={alarmSettings?.alarmsEnabled ? 'text-emerald-700' : 'text-slate-500'}>
              {alarmSettings?.alarmsEnabled ? 'Active' : 'Disabled'}
            </strong>
          </span>
          <span className="text-slate-600">
            Today: <strong className="text-emerald-700">{takenToday} completed</strong>
            {' · '}
            <strong className="text-rose-700">{missedToday} missed</strong>
          </span>
          <Link to="/notifications" className="inline-flex items-center gap-1.5 font-semibold text-sky-700">
            <Bell className="h-4 w-4" />
            Notifications {unreadCount > 0 && `(${unreadCount})`}
          </Link>
        </div>
      </section>

      {/* Main Grid: Upcoming Reminders + Weekly Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upcoming & Due Reminders */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-100 shadow-xs flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Today&apos;s Reminders</h2>
              <p className="text-xs text-slate-500">Mark doses as taken or skipped</p>
            </div>
            <Link to="/schedule" className="text-xs font-semibold text-sky-600 hover:text-sky-700">
              Full Schedule
            </Link>
          </div>

          {todaySlots.length === 0 ? (
            <EmptyState
              icon={Clock}
              title="No reminders today"
              description="Add a medicine with reminder times to see your daily schedule here."
              action={
                <Link
                  to="/add-medicine"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700"
                >
                  <PlusCircle className="h-4 w-4" /> Add Medicine
                </Link>
              }
            />
          ) : (
            <div className="space-y-3 overflow-y-auto max-h-80 pr-1">
              {todaySlots.map((slot) => (
                <div
                  key={slot.key}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-100 bg-slate-50/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {slot.medicineName}
                      </p>
                      <StatusBadge status={slot.status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatTime12h(slot.scheduledTime)} • {slot.dosage}
                    </p>
                  </div>

                  {slot.status !== 'taken' && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleQuickAction(slot, 'taken')}
                        disabled={busyKey === slot.key}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition disabled:opacity-50"
                      >
                        Take
                      </button>
                      {slot.status !== 'skipped' && (
                        <button
                          onClick={() => handleQuickAction(slot, 'skipped')}
                          disabled={busyKey === slot.key}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-medium transition disabled:opacity-50"
                        >
                          Skip
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Weekly Adherence Chart */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-100 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Weekly Adherence</h2>
              <p className="text-xs text-slate-500">
                7-day adherence rate: {weeklyStats.adherencePercentage}% overall
              </p>
            </div>
            <Link to="/analytics" className="text-xs font-semibold text-sky-600 hover:text-sky-700">
              Detailed Analytics
            </Link>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyStats.dailySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#64748b' }} unit="%" />
                <Tooltip
                  formatter={(value) => [`${value}%`, 'Adherence']}
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="adherence" fill="#0284c7" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-sky-600" />
            <h2 className="text-lg font-bold text-slate-900">Recent Activity</h2>
          </div>
          <Link to="/doses" className="text-xs font-semibold text-sky-600 hover:text-sky-700">
            View Dose History
          </Link>
        </div>

        {recentActivity.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            No dose or stock activity recorded yet. Start by taking a scheduled dose.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentActivity.map((act) => (
              <div key={act.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{act.title}</p>
                  <p className="text-xs text-slate-500">{act.subtitle}</p>
                </div>
                <StatusBadge status={act.status} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
