const STYLES = {
  taken: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  missed: 'bg-rose-50 text-rose-700 border-rose-200',
  skipped: 'bg-amber-50 text-amber-700 border-amber-200',
  upcoming: 'bg-sky-50 text-sky-700 border-sky-200',
  active: 'bg-teal-50 text-teal-700 border-teal-200',
  completed: 'bg-slate-100 text-slate-600 border-slate-200',
  low_stock: 'bg-amber-50 text-amber-700 border-amber-200',
  out_of_stock: 'bg-rose-50 text-rose-700 border-rose-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  accepted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};

const LABELS = {
  taken: 'Taken',
  missed: 'Missed',
  skipped: 'Skipped',
  upcoming: 'Upcoming',
  active: 'Active',
  completed: 'Completed',
  low_stock: 'Low Stock',
  out_of_stock: 'Out of Stock',
  pending: 'Pending',
  accepted: 'Accepted',
  rejected: 'Rejected',
};

export default function StatusBadge({ status, customLabel }) {
  const normalized = (status || 'upcoming').toLowerCase();
  const cls = STYLES[normalized] || STYLES.upcoming;
  const label = customLabel || LABELS[normalized] || status;

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}
    >
      {label}
    </span>
  );
}
