import { useMemo } from 'react';
import { BarChart3, CheckCircle2, XCircle, SkipForward, Calendar } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { calculateAdherenceStats } from '../utils/adherenceUtils';
import LoadingSpinner from '../components/LoadingSpinner';
import EmptyState from '../components/EmptyState';

const PIE_COLORS = ['#10b981', '#f43f5e', '#f59e0b'];

export default function AnalyticsPage() {
  const { userProfile } = useAuth();
  const { medicines, reminders, doseRecords, dataLoading } = useData();
  const tz = userProfile?.timezone;

  const dailyStats = useMemo(
    () =>
      calculateAdherenceStats({
        medicines,
        reminders,
        doseRecords,
        days: 1,
        timeZone: tz,
      }),
    [medicines, reminders, doseRecords, tz]
  );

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

  const monthlyStats = useMemo(
    () =>
      calculateAdherenceStats({
        medicines,
        reminders,
        doseRecords,
        days: 30,
        timeZone: tz,
      }),
    [medicines, reminders, doseRecords, tz]
  );

  if (dataLoading) {
    return <LoadingSpinner label="Calculating adherence analytics..." />;
  }

  const pieData = [
    { name: 'Taken', value: monthlyStats.totalTaken },
    { name: 'Missed', value: monthlyStats.totalMissed },
    { name: 'Skipped', value: monthlyStats.totalSkipped },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Adherence Analytics</h1>
        <p className="text-sm text-slate-500">
          Real-time adherence metrics calculated from your scheduled and recorded doses (future
          doses excluded).
        </p>
      </div>

      {/* Adherence Progress Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: 'Daily Adherence', pct: dailyStats.adherencePercentage, stats: dailyStats },
          { label: 'Weekly Adherence (7d)', pct: weeklyStats.adherencePercentage, stats: weeklyStats },
          {
            label: 'Monthly Adherence (30d)',
            pct: monthlyStats.adherencePercentage,
            stats: monthlyStats,
          },
        ].map((card) => (
          <div key={card.label} className="bg-white rounded-2xl p-5 border border-slate-100 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                {card.label}
              </span>
              <span className="text-lg font-bold text-sky-600">{card.pct}%</span>
            </div>
            <div className="mt-3 h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-teal-500 transition-all duration-500"
                style={{ width: `${card.pct}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 mt-2">
              {card.stats.totalTaken} taken of {card.stats.totalScheduled} elapsed doses
            </p>
          </div>
        ))}
      </div>

      {/* 30-day Dose Totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">Total Scheduled (30d)</p>
            <p className="text-xl font-bold text-slate-900">{monthlyStats.totalScheduled}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">Total Taken (30d)</p>
            <p className="text-xl font-bold text-emerald-700">{monthlyStats.totalTaken}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
            <XCircle className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">Total Missed (30d)</p>
            <p className="text-xl font-bold text-rose-700">{monthlyStats.totalMissed}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-xs flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <SkipForward className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">Total Skipped (30d)</p>
            <p className="text-xl font-bold text-amber-700">{monthlyStats.totalSkipped}</p>
          </div>
        </div>
      </div>

      {medicines.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title="No analytics data yet"
          description="Add medicines and log doses to visualize your adherence charts."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Weekly Bar Chart */}
          <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-100 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 mb-4">Weekly Adherence (%)</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyStats.dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip formatter={(val) => [`${val}%`, 'Adherence']} />
                  <Bar dataKey="adherence" fill="#0284c7" radius={[6, 6, 0, 0]} maxBarSize={38} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Dose Status Pie Chart */}
          <div className="lg:col-span-6 bg-white rounded-2xl p-6 border border-slate-100 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 mb-4">
              Dose Status Breakdown (30 Days)
            </h2>
            {pieData.length === 0 ? (
              <div className="h-72 flex items-center justify-center text-sm text-slate-400">
                No elapsed doses in the last 30 days.
              </div>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={95}
                      paddingAngle={4}
                    >
                      {pieData.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Monthly Line Chart */}
          <div className="lg:col-span-12 bg-white rounded-2xl p-6 border border-slate-100 shadow-xs">
            <h2 className="text-base font-bold text-slate-900 mb-4">
              30-Day Adherence Trend
            </h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthlyStats.dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip formatter={(val) => [`${val}%`, 'Adherence']} />
                  <Line
                    type="monotone"
                    dataKey="adherence"
                    stroke="#0d9488"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
