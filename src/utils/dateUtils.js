export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function getLocalDateString(date = new Date(), timeZone) {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(date);
  } catch {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function getLocalTimeString(date = new Date(), timeZone) {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const str = formatter.format(date);
    return str.startsWith('24:') ? `00:${str.slice(3)}` : str;
  } catch {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
}

export function getWeekdayName(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return WEEKDAYS[dt.getDay()];
}

export function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + delta);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatDisplayDate(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatTime12h(time24) {
  if (!time24 || !time24.includes(':')) return time24 || '—';
  const [hStr, mStr] = time24.split(':');
  let h = Number(hStr);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${mStr} ${ampm}`;
}

export function timeToMinutes(time24) {
  const [h, m] = (time24 || '00:00').split(':').map(Number);
  return h * 60 + m;
}

export function buildDoseRecordId(userId, medicineId, doseDate, scheduledTime) {
  return `${userId}_${medicineId}_${doseDate}_${scheduledTime.replace(':', '')}`;
}

/**
 * Generates all scheduled dose slots for a given dateStr ('YYYY-MM-DD')
 * based on active medicines and reminders.
 */
export function getScheduledDosesForDate({ dateStr, medicines, reminders, doseRecords, todayStr, nowTimeStr }) {
  const dayName = getWeekdayName(dateStr);
  const medMap = new Map(medicines.map((m) => [m.id, m]));
  const recordMap = new Map(
    doseRecords.map((r) => [`${r.medicineId}_${r.doseDate}_${r.scheduledTime}`, r])
  );

  const slots = [];
  const seenKeys = new Set();

  for (const rem of reminders) {
    if (rem.isActive === false) continue;
    const med = medMap.get(rem.medicineId);
    if (!med || med.status !== 'active') continue;
    if (med.startDate && dateStr < med.startDate) continue;
    if (med.endDate && dateStr > med.endDate) continue;
    if (rem.repeatDays && rem.repeatDays.length > 0 && !rem.repeatDays.includes(dayName)) {
      continue;
    }

    const key = `${med.id}_${dateStr}_${rem.reminderTime}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const existingRecord = recordMap.get(key);
    let status = existingRecord?.status;

    if (!status) {
      if (dateStr < todayStr) {
        status = 'missed';
      } else if (dateStr > todayStr) {
        status = 'upcoming';
      } else {
        // Same day: if scheduled time + 30 min grace period has passed, treat as missed/due
        const diff = timeToMinutes(nowTimeStr) - timeToMinutes(rem.reminderTime);
        status = diff > 30 ? 'missed' : 'upcoming';
      }
    }

    slots.push({
      key,
      reminderId: rem.id,
      medicineId: med.id,
      medicineName: med.medicineName,
      category: med.category,
      dosage: med.dosage,
      instructions: med.instructions,
      stockQuantity: med.stockQuantity,
      lowStockThreshold: med.lowStockThreshold,
      doseDate: dateStr,
      scheduledTime: rem.reminderTime,
      actualTakenTime: existingRecord?.actualTakenTime || null,
      status,
      recordId: existingRecord?.id || null,
      isFuture: dateStr > todayStr || (dateStr === todayStr && timeToMinutes(rem.reminderTime) > timeToMinutes(nowTimeStr)),
    });
  }

  slots.sort((a, b) => timeToMinutes(a.scheduledTime) - timeToMinutes(b.scheduledTime));
  return slots;
}
