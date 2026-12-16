import { addDays, getScheduledDosesForDate, getLocalDateString, getLocalTimeString } from './dateUtils.js';

/**
 * Calculates adherence metrics over a date range [startDate, endDate] (inclusive).
 * Strictly follows: Adherence Percentage = (Taken Doses / Total Scheduled Doses) * 100
 * and NEVER counts future doses as missed or in elapsed scheduled denominator.
 */
export function calculateAdherenceStats({
  medicines,
  reminders,
  doseRecords,
  days = 7,
  timeZone,
}) {
  const todayStr = getLocalDateString(new Date(), timeZone);
  const nowTimeStr = getLocalTimeString(new Date(), timeZone);

  let totalScheduledElapsed = 0;
  let totalTaken = 0;
  let totalMissed = 0;
  let totalSkipped = 0;
  let totalUpcoming = 0;

  const dailySeries = [];

  for (let i = days - 1; i >= 0; i--) {
    const dateStr = addDays(todayStr, -i);
    const slots = getScheduledDosesForDate({
      dateStr,
      medicines,
      reminders,
      doseRecords,
      todayStr,
      nowTimeStr,
    });

    let dayScheduledElapsed = 0;
    let dayTaken = 0;
    let dayMissed = 0;
    let daySkipped = 0;

    for (const slot of slots) {
      if (slot.status === 'taken') {
        dayTaken += 1;
        dayScheduledElapsed += 1;
      } else if (slot.status === 'missed') {
        dayMissed += 1;
        dayScheduledElapsed += 1;
      } else if (slot.status === 'skipped') {
        daySkipped += 1;
        dayScheduledElapsed += 1;
      } else if (slot.status === 'upcoming') {
        totalUpcoming += 1;
      }
    }

    totalScheduledElapsed += dayScheduledElapsed;
    totalTaken += dayTaken;
    totalMissed += dayMissed;
    totalSkipped += daySkipped;

    const dayAdherence =
      dayScheduledElapsed > 0 ? Math.round((dayTaken / dayScheduledElapsed) * 100) : 0;

    const [, mm, dd] = dateStr.split('-');
    dailySeries.push({
      date: dateStr,
      label: `${mm}/${dd}`,
      adherence: dayAdherence,
      taken: dayTaken,
      missed: dayMissed,
      skipped: daySkipped,
      scheduled: dayScheduledElapsed,
    });
  }

  const adherencePercentage =
    totalScheduledElapsed > 0
      ? Math.round((totalTaken / totalScheduledElapsed) * 100)
      : 0;

  return {
    adherencePercentage,
    totalScheduled: totalScheduledElapsed,
    totalTaken,
    totalMissed,
    totalSkipped,
    totalUpcoming,
    dailySeries,
  };
}
