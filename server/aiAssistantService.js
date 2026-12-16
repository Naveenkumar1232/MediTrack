const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const FALLBACK_NOT_FOUND =
  "I couldn't find this information in your saved medication records. Please check your prescription or consult your pharmacist or doctor.";

const SAFETY_DOSAGE_CHANGE =
  'I cannot recommend changing your prescribed dosage. Please follow your prescription and consult your doctor or pharmacist.';

const SAFETY_PRESCRIBE =
  'I can show your saved medication information, but I cannot prescribe a new medicine. Please consult a healthcare professional.';

const SAFETY_EMERGENCY =
  'If you are experiencing a medical emergency, severe allergic reaction, or possible overdose, please contact your local emergency services immediately (such as 911 or 112) or go to the nearest emergency room.';

function getLocalDateString(date = new Date(), timeZone = 'UTC') {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function getLocalTimeString(date = new Date(), timeZone = 'UTC') {
  try {
    const str = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
    return str.startsWith('24:') ? `00:${str.slice(3)}` : str;
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

function getWeekdayName(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function timeToMinutes(time24) {
  const [h, m] = String(time24 || '00:00').split(':').map(Number);
  return h * 60 + m;
}

function formatTime12h(time24) {
  if (!time24 || !time24.includes(':')) return time24 || '—';
  const [hStr, mStr] = time24.split(':');
  let h = Number(hStr);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${mStr} ${ampm}`;
}

function getScheduledDosesForDate({ dateStr, medicines, reminders, doseRecords, todayStr, nowTimeStr }) {
  const dayName = getWeekdayName(dateStr);
  const medMap = new Map((medicines || []).map((m) => [m.id, m]));
  const recordMap = new Map(
    (doseRecords || []).map((r) => [`${r.medicineId}_${r.doseDate}_${r.scheduledTime}`, r])
  );

  const slots = [];
  const seen = new Set();

  for (const rem of reminders || []) {
    if (rem.isActive === false) continue;
    const med = medMap.get(rem.medicineId);
    if (!med || med.status !== 'active') continue;
    if (med.startDate && dateStr < med.startDate) continue;
    if (med.endDate && dateStr > med.endDate) continue;
    if (rem.repeatDays && rem.repeatDays.length > 0 && !rem.repeatDays.includes(dayName)) {
      continue;
    }

    const key = `${med.id}_${dateStr}_${rem.reminderTime}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const existing = recordMap.get(key);
    let status = existing?.status;
    if (!status) {
      if (dateStr < todayStr) status = 'missed';
      else if (dateStr > todayStr) status = 'upcoming';
      else {
        const diff = timeToMinutes(nowTimeStr) - timeToMinutes(rem.reminderTime);
        status = diff > 30 ? 'missed' : 'upcoming';
      }
    }

    slots.push({
      medicineId: med.id,
      medicineName: med.medicineName,
      dosage: med.dosage,
      instructions: med.instructions || med.foodTiming || '',
      doseDate: dateStr,
      scheduledTime: rem.reminderTime,
      scheduledTime12h: formatTime12h(rem.reminderTime),
      actualTakenTime: existing?.actualTakenTime || null,
      status,
    });
  }

  slots.sort((a, b) => timeToMinutes(a.scheduledTime) - timeToMinutes(b.scheduledTime));
  return slots;
}

function calculateAdherence({ medicines, reminders, doseRecords, days = 7, timeZone }) {
  const todayStr = getLocalDateString(new Date(), timeZone);
  const nowTimeStr = getLocalTimeString(new Date(), timeZone);

  let totalScheduled = 0;
  let totalTaken = 0;
  let totalMissed = 0;
  let totalSkipped = 0;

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
    for (const s of slots) {
      if (s.status === 'taken') {
        totalTaken += 1;
        totalScheduled += 1;
      } else if (s.status === 'missed') {
        totalMissed += 1;
        totalScheduled += 1;
      } else if (s.status === 'skipped') {
        totalSkipped += 1;
        totalScheduled += 1;
      }
    }
  }

  return {
    adherencePercentage: totalScheduled > 0 ? Math.round((totalTaken / totalScheduled) * 100) : 0,
    totalScheduled,
    totalTaken,
    totalMissed,
    totalSkipped,
  };
}

function checkMedicalSafety(question) {
  const q = question.toLowerCase();

  // 1. Emergency detection
  if (
    /\b(chest pain|trouble breathing|difficulty breathing|can'?t breathe|overdose|took too many|anaphylaxis|throat\s+(is\s+)?swelling|swollen throat|tongue\s+(is\s+)?swelling|severe allergic|unconscious|seizure|suicid)\b/.test(
      q
    )
  ) {
    return { blocked: true, intent: 'safety_emergency', answer: SAFETY_EMERGENCY };
  }

  // 2. Dosage change / stopping prescribed medication
  if (
    /\b(two|2|double|extra|more|increase|decrease|reduce|half|triple)\s+(tablets?|pills?|capsules?|doses?|drops?)\s+(instead|at once|together)?/.test(
      q
    ) ||
    /\b(change|adjust|double|increase|decrease|reduce|skip forever|stop taking|quit taking)\b.*\b(dosage|dose|medicine|medication|tablet|pill|prescription)\b/.test(
      q
    ) ||
    /\bcan i take (two|double|extra|more|less|half)\b/.test(q)
  ) {
    return { blocked: true, intent: 'safety_dosage_change', answer: SAFETY_DOSAGE_CHANGE };
  }

  // 3. Prescribing, diagnosing, alternatives, or unsupported interactions/safety claims
  if (
    /\b(what|which)\s+(medicine|medication|drug|pill|tablet)\s+(should i|can i|to)\s+take\s+for\b/.test(
      q
    ) ||
    /\b(prescribe|diagnose|diagnosis|alternative medicine|substitute medicine|replace my medicine|what should i take for)\b/.test(
      q
    ) ||
    /\b(drug interaction|interact with|safe to mix|is it safe to take)\b/.test(q)
  ) {
    return { blocked: true, intent: 'safety_prescribe', answer: SAFETY_PRESCRIBE };
  }

  return { blocked: false };
}

function buildMedicationContext(snapshot) {
  const medicines = snapshot?.medicines || [];
  const reminders = snapshot?.reminders || [];
  const doseRecords = snapshot?.doseRecords || [];
  const timeZone = snapshot?.timezone || 'UTC';

  const now = new Date();
  const todayStr = getLocalDateString(now, timeZone);
  const tomorrowStr = addDays(todayStr, 1);
  const nowTimeStr = getLocalTimeString(now, timeZone);
  const nowMins = timeToMinutes(nowTimeStr);

  const todaySlots = getScheduledDosesForDate({
    dateStr: todayStr,
    medicines,
    reminders,
    doseRecords,
    todayStr,
    nowTimeStr,
  });

  const tomorrowSlots = getScheduledDosesForDate({
    dateStr: tomorrowStr,
    medicines,
    reminders,
    doseRecords,
    todayStr,
    nowTimeStr,
  });

  const weekSchedule = [];
  for (let i = 0; i < 7; i++) {
    const dStr = addDays(todayStr, i);
    weekSchedule.push({
      date: dStr,
      weekday: getWeekdayName(dStr),
      doses: getScheduledDosesForDate({
        dateStr: dStr,
        medicines,
        reminders,
        doseRecords,
        todayStr,
        nowTimeStr,
      }),
    });
  }

  const upcomingToday = todaySlots.filter(
    (s) => s.status === 'upcoming' && timeToMinutes(s.scheduledTime) >= nowMins
  );
  const nextMedicine = upcomingToday[0] || tomorrowSlots[0] || null;

  const weeklyAdherence = calculateAdherence({
    medicines,
    reminders,
    doseRecords,
    days: 7,
    timeZone,
  });

  const dailyAdherence = calculateAdherence({
    medicines,
    reminders,
    doseRecords,
    days: 1,
    timeZone,
  });

  return {
    todayStr,
    tomorrowStr,
    nowTimeStr,
    timeZone,
    medicines,
    reminders,
    doseRecords,
    todaySlots,
    tomorrowSlots,
    weekSchedule,
    upcomingToday,
    nextMedicine,
    dailyAdherence,
    weeklyAdherence,
  };
}

function resolveTargetMedicine(question, context, contextState) {
  const q = question.toLowerCase();
  const meds = context.medicines || [];

  // Direct match by medicine name
  const sorted = [...meds].sort(
    (a, b) => (b.medicineName?.length || 0) - (a.medicineName?.length || 0)
  );
  for (const med of sorted) {
    const name = (med.medicineName || '').trim().toLowerCase();
    if (name && q.includes(name)) {
      return med;
    }
  }

  // Ordinal / pronoun follow-up resolution against previous turn's medicines
  const lastIds = contextState?.lastMedicineIds || [];
  if (lastIds.length > 0) {
    const lookup = (idx) => meds.find((m) => m.id === lastIds[idx]) || null;
    if (/\b(first|1st)\b/.test(q)) return lookup(0);
    if (/\b(second|2nd)\b/.test(q)) return lookup(1);
    if (/\b(third|3rd)\b/.test(q)) return lookup(2);
    if (/\blast\b/.test(q)) return lookup(lastIds.length - 1);
    if (/\b(it|this|that|this medicine|that medicine|this one|that one)\b/.test(q)) {
      return lookup(0);
    }
  }

  // If user asks generically about "my medicine" and has only 1 active medicine
  const activeMeds = meds.filter((m) => m.status === 'active');
  if (/\b(this|the|my)\s+medicine\b/.test(q) && activeMeds.length === 1) {
    return activeMeds[0];
  }

  return null;
}

function formatSlotList(slots) {
  return slots
    .map(
      (s) =>
        `• ${s.medicineName} (${s.dosage}) at ${s.scheduledTime12h}${
          s.instructions ? ` — ${s.instructions}` : ''
        } [${s.status}]`
    )
    .join('\n');
}

function estimateDaysRemaining(med, reminders) {
  if (med.stockQuantity === undefined || med.stockQuantity === null || med.stockQuantity === '') {
    return null;
  }
  const stock = Number(med.stockQuantity);
  if (Number.isNaN(stock)) return null;
  const activeRems = (reminders || []).filter(
    (r) => r.medicineId === med.id && r.isActive !== false
  );
  if (activeRems.length === 0) return null;
  const dosesPerWeek = activeRems.reduce(
    (sum, r) => sum + (r.repeatDays?.length ? r.repeatDays.length : 7),
    0
  );
  const dosesPerDay = dosesPerWeek / 7;
  if (dosesPerDay <= 0) return null;
  const doseQty = Math.max(1, Number(med.doseQuantity) || 1);
  return Math.floor(stock / (dosesPerDay * doseQty));
}

function answerWithGroundedRules({ question, context, contextState }) {
  const q = question.toLowerCase().trim();
  const meds = context.medicines;

  if (meds.length === 0) {
    return {
      intent: 'no_records',
      answer:
        "You don't have any saved medicines in MediTrack yet. Add a medicine in 'Add Medicine' so I can answer questions about your schedule, dosages, doses, and stock.",
      contextState: { lastMedicineIds: [] },
    };
  }

  const targetMed = resolveTargetMedicine(question, context, contextState);
  const trackIds = (slots) => [...new Set(slots.map((s) => s.medicineId))];

  // --- C. DOSE TRACKING QUESTIONS ---
  if (
    /\b(did i take|have i taken|already took|was .* taken)\b/.test(q)
  ) {
    if (/\bmorning\b/.test(q)) {
      const morningSlots = context.todaySlots.filter((s) => timeToMinutes(s.scheduledTime) < 12 * 60);
      if (morningSlots.length === 0) {
        return {
          intent: 'dose_morning_status',
          answer: 'You have no morning medicines scheduled today in your saved records.',
          contextState: { lastMedicineIds: [] },
        };
      }
      return {
        intent: 'dose_morning_status',
        answer: `Here is your morning dose status for today (${context.todayStr}):\n${formatSlotList(
          morningSlots
        )}`,
        contextState: { lastMedicineIds: trackIds(morningSlots) },
      };
    }

    if (/\b(tonight|evening|night)\b/.test(q)) {
      const nightSlots = context.todaySlots.filter((s) => timeToMinutes(s.scheduledTime) >= 17 * 60);
      if (nightSlots.length === 0) {
        return {
          intent: 'dose_night_status',
          answer: 'You have no evening or tonight medicines scheduled today in your saved records.',
          contextState: { lastMedicineIds: [] },
        };
      }
      return {
        intent: 'dose_night_status',
        answer: `Here is your evening/tonight dose status for today:\n${formatSlotList(nightSlots)}`,
        contextState: { lastMedicineIds: trackIds(nightSlots) },
      };
    }

    if (targetMed) {
      const medSlots = context.todaySlots.filter((s) => s.medicineId === targetMed.id);
      if (medSlots.length === 0) {
        return {
          intent: 'dose_medicine_status',
          answer: `${targetMed.medicineName} has no scheduled doses today (${context.todayStr}).`,
          contextState: { lastMedicineIds: [targetMed.id] },
        };
      }
      const details = medSlots
        .map(
          (s) =>
            `• ${s.scheduledTime12h}: ${s.status}${
              s.actualTakenTime ? ` (taken at ${formatTime12h(s.actualTakenTime)})` : ''
            }`
        )
        .join('\n');
      return {
        intent: 'dose_medicine_status',
        answer: `Your dose tracking record for ${targetMed.medicineName} today shows:\n${details}`,
        contextState: { lastMedicineIds: [targetMed.id] },
      };
    }
  }

  if (/\b(missed|overdue|late)\b/.test(q)) {
    const missedToday = context.todaySlots.filter((s) => s.status === 'missed');
    if (missedToday.length === 0) {
      return {
        intent: 'missed_doses',
        answer: `You have no missed or overdue doses today (${context.todayStr}).`,
        contextState: { lastMedicineIds: [] },
      };
    }
    return {
      intent: 'missed_doses',
      answer: `You have ${missedToday.length} missed/overdue dose(s) today:\n${formatSlotList(
        missedToday
      )}`,
      contextState: { lastMedicineIds: trackIds(missedToday) },
    };
  }

  if (/\b(adherence|compliance|percentage)\b/.test(q)) {
    const w = context.weeklyAdherence;
    const d = context.dailyAdherence;
    return {
      intent: 'adherence',
      answer: `Your weekly (7-day) adherence is ${w.adherencePercentage}% (${w.totalTaken} taken out of ${w.totalScheduled} elapsed scheduled doses; ${w.totalMissed} missed, ${w.totalSkipped} skipped). Today's adherence is ${d.adherencePercentage}% (${d.totalTaken}/${d.totalScheduled} elapsed doses).`,
      contextState,
    };
  }

  if (/\b(completed|taken today|doses have i completed|doses taken|show my completed)\b/.test(q)) {
    if (/\bweek\b/.test(q)) {
      const w = context.weeklyAdherence;
      return {
        intent: 'completed_doses_week',
        answer: `This week (last 7 days), you have completed ${w.totalTaken} dose(s) out of ${w.totalScheduled} scheduled elapsed doses (${w.adherencePercentage}% adherence).`,
        contextState,
      };
    }
    const takenToday = context.todaySlots.filter((s) => s.status === 'taken');
    if (takenToday.length === 0) {
      return {
        intent: 'completed_doses_today',
        answer: `You haven't marked any doses as taken yet today (${context.todayStr}).`,
        contextState: { lastMedicineIds: [] },
      };
    }
    return {
      intent: 'completed_doses_today',
      answer: `You have completed ${takenToday.length} dose(s) today:\n${formatSlotList(takenToday)}`,
      contextState: { lastMedicineIds: trackIds(takenToday) },
    };
  }

  // --- A & D. SCHEDULE & REMINDER QUESTIONS ---
  if (/\b(next medicine|next reminder|next dose|coming up|upcoming)\b/.test(q)) {
    if (!context.nextMedicine) {
      return {
        intent: 'next_medicine',
        answer: 'You have no upcoming scheduled doses found for today or tomorrow.',
        contextState: { lastMedicineIds: [] },
      };
    }
    const n = context.nextMedicine;
    const whenLabel = n.doseDate === context.todayStr ? 'today' : `tomorrow (${n.doseDate})`;
    return {
      intent: 'next_medicine',
      answer: `Your next scheduled medicine is ${n.medicineName} (${n.dosage}) ${whenLabel} at ${n.scheduledTime12h}${
        n.instructions ? ` — ${n.instructions}` : ''
      }.`,
      contextState: { lastMedicineIds: [n.medicineId] },
    };
  }

  if (/\bmorning\b/.test(q)) {
    const morning = context.todaySlots.filter((s) => timeToMinutes(s.scheduledTime) < 12 * 60);
    if (morning.length === 0) {
      return {
        intent: 'schedule_morning',
        answer: 'You have no morning medicines scheduled for today.',
        contextState: { lastMedicineIds: [] },
      };
    }
    return {
      intent: 'schedule_morning',
      answer: `Your morning medicines for today:\n${formatSlotList(morning)}`,
      contextState: { lastMedicineIds: trackIds(morning) },
    };
  }

  if (/\b(tonight|evening|night)\b/.test(q)) {
    const tonight = context.todaySlots.filter((s) => timeToMinutes(s.scheduledTime) >= 17 * 60);
    if (tonight.length === 0) {
      return {
        intent: 'schedule_tonight',
        answer: 'You have no medicines scheduled for tonight in your saved records.',
        contextState: { lastMedicineIds: [] },
      };
    }
    return {
      intent: 'schedule_tonight',
      answer: `According to your saved schedule, here are your medicines for tonight:\n${formatSlotList(
        tonight
      )}`,
      contextState: { lastMedicineIds: trackIds(tonight) },
    };
  }

  if (/\btomorrow\b/.test(q)) {
    if (context.tomorrowSlots.length === 0) {
      return {
        intent: 'schedule_tomorrow',
        answer: `You have no medicines scheduled for tomorrow (${context.tomorrowStr}).`,
        contextState: { lastMedicineIds: [] },
      };
    }
    return {
      intent: 'schedule_tomorrow',
      answer: `Your scheduled medicines for tomorrow (${context.tomorrowStr}):\n${formatSlotList(
        context.tomorrowSlots
      )}`,
      contextState: { lastMedicineIds: trackIds(context.tomorrowSlots) },
    };
  }

  if (/\b(this week|weekly schedule|schedule for this week)\b/.test(q)) {
    const lines = context.weekSchedule
      .map((day) => {
        if (day.doses.length === 0) return `• ${day.weekday} (${day.date}): No scheduled doses`;
        const summary = day.doses
          .map((d) => `${d.medicineName} (${d.dosage}) at ${d.scheduledTime12h}`)
          .join(', ');
        return `• ${day.weekday} (${day.date}): ${summary}`;
      })
      .join('\n');
    return {
      intent: 'schedule_week',
      answer: `Here is your 7-day medication schedule:\n${lines}`,
      contextState: {
        lastMedicineIds: trackIds(context.weekSchedule.flatMap((d) => d.doses)),
      },
    };
  }

  if (/\b(today|reminders|schedule)\b/.test(q) && !targetMed) {
    if (context.todaySlots.length === 0) {
      return {
        intent: 'schedule_today',
        answer: `You have no medicines scheduled for today (${context.todayStr}).`,
        contextState: { lastMedicineIds: [] },
      };
    }
    return {
      intent: 'schedule_today',
      answer: `Here are your scheduled medicines for today (${context.todayStr}):\n${formatSlotList(
        context.todaySlots
      )}`,
      contextState: { lastMedicineIds: trackIds(context.todaySlots) },
    };
  }

  // --- E. MEDICINE STOCK QUESTIONS ---
  if (/\b(refill|low stock|running low|out of stock|need refilling|needs refilling)\b/.test(q)) {
    const withStock = meds.filter(
      (m) => m.stockQuantity !== undefined && m.stockQuantity !== null && m.stockQuantity !== ''
    );
    if (withStock.length === 0) {
      return { intent: 'stock_missing', answer: FALLBACK_NOT_FOUND, contextState };
    }
    const needingRefill = withStock.filter(
      (m) => Number(m.stockQuantity) <= Number(m.lowStockThreshold ?? 5)
    );
    if (needingRefill.length === 0) {
      const summary = withStock
        .map((m) => `• ${m.medicineName}: ${m.stockQuantity} units remaining`)
        .join('\n');
      return {
        intent: 'stock_refill',
        answer: `All tracked medicines are currently above their low-stock thresholds:\n${summary}`,
        contextState: { lastMedicineIds: withStock.map((m) => m.id) },
      };
    }
    const list = needingRefill
      .map(
        (m) =>
          `• ${m.medicineName}: ${m.stockQuantity} left (low-stock threshold: ${
            m.lowStockThreshold ?? 5
          })`
      )
      .join('\n');
    return {
      intent: 'stock_refill',
      answer: `These medicines are low on stock or need refilling:\n${list}`,
      contextState: { lastMedicineIds: needingRefill.map((m) => m.id) },
    };
  }

  if (/\b(stock|left|remaining|tablets|capsules|how many|when will .* finish|run out)\b/.test(q)) {
    if (targetMed) {
      if (
        targetMed.stockQuantity === undefined ||
        targetMed.stockQuantity === null ||
        targetMed.stockQuantity === ''
      ) {
        return {
          intent: 'stock_missing',
          answer: FALLBACK_NOT_FOUND,
          contextState: { lastMedicineIds: [targetMed.id] },
        };
      }
      const daysLeft = estimateDaysRemaining(targetMed, context.reminders);
      const daysMsg =
        daysLeft !== null
          ? ` Based on your active schedule, this will last approximately ${daysLeft} day(s).`
          : '';
      return {
        intent: 'stock_medicine',
        answer: `You have ${targetMed.stockQuantity} unit(s) of ${targetMed.medicineName} remaining (low-stock alert at ${
          targetMed.lowStockThreshold ?? 5
        }).${daysMsg}`,
        contextState: { lastMedicineIds: [targetMed.id] },
      };
    }

    const withStock = meds.filter(
      (m) => m.stockQuantity !== undefined && m.stockQuantity !== null && m.stockQuantity !== ''
    );
    if (withStock.length === 0) {
      return { intent: 'stock_missing', answer: FALLBACK_NOT_FOUND, contextState };
    }
    const lines = withStock
      .map((m) => {
        const d = estimateDaysRemaining(m, context.reminders);
        return `• ${m.medicineName}: ${m.stockQuantity} remaining${
          d !== null ? ` (~${d} days left)` : ''
        }`;
      })
      .join('\n');
    return {
      intent: 'stock_overview',
      answer: `Here is your saved medicine stock status:\n${lines}`,
      contextState: { lastMedicineIds: withStock.map((m) => m.id) },
    };
  }

  // --- B. MEDICINE INFORMATION QUESTIONS ---
  if (/\b(currently active|which medicines are active|active medicines|my medicines|list medicines)\b/.test(q)) {
    const active = meds.filter((m) => m.status === 'active');
    if (active.length === 0) {
      return {
        intent: 'active_medicines',
        answer: 'You currently have no active medicines in your saved records.',
        contextState: { lastMedicineIds: [] },
      };
    }
    const lines = active
      .map((m) => `• ${m.medicineName} — ${m.dosage} (${m.frequency})`)
      .join('\n');
    return {
      intent: 'active_medicines',
      answer: `Your currently active medicines:\n${lines}`,
      contextState: { lastMedicineIds: active.map((m) => m.id) },
    };
  }

  if (targetMed) {
    if (/\b(dosage|dose|strength|how much)\b/.test(q)) {
      if (!targetMed.dosage) {
        return {
          intent: 'medicine_dosage_missing',
          answer: FALLBACK_NOT_FOUND,
          contextState: { lastMedicineIds: [targetMed.id] },
        };
      }
      return {
        intent: 'medicine_dosage',
        answer: `${targetMed.medicineName} has a saved dosage of ${targetMed.dosage}.`,
        contextState: { lastMedicineIds: [targetMed.id] },
      };
    }

    if (/\b(how many times|frequency|how often)\b/.test(q)) {
      if (!targetMed.frequency) {
        return {
          intent: 'medicine_frequency_missing',
          answer: FALLBACK_NOT_FOUND,
          contextState: { lastMedicineIds: [targetMed.id] },
        };
      }
      const times = (targetMed.reminderTimes || []).map(formatTime12h).join(', ');
      return {
        intent: 'medicine_frequency',
        answer: `Your saved prescription frequency for ${targetMed.medicineName} is ${targetMed.frequency}${
          times ? ` (scheduled at ${times})` : ''
        }.`,
        contextState: { lastMedicineIds: [targetMed.id] },
      };
    }

    if (/\b(instruction|food|before|after|with)\b/.test(q)) {
      const instr = targetMed.instructions || targetMed.foodTiming || targetMed.additionalInstructions;
      if (!instr) {
        return {
          intent: 'medicine_instructions_missing',
          answer: FALLBACK_NOT_FOUND,
          contextState: { lastMedicineIds: [targetMed.id] },
        };
      }
      return {
        intent: 'medicine_instructions',
        answer: `Saved instructions for ${targetMed.medicineName}: ${instr}.`,
        contextState: { lastMedicineIds: [targetMed.id] },
      };
    }

    if (/\b(end|finish|start|expire|when does)\b/.test(q)) {
      if (!targetMed.endDate && /\bend\b/.test(q)) {
        return {
          intent: 'medicine_end_date_missing',
          answer: `${targetMed.medicineName} does not have an end date saved (started ${
            targetMed.startDate || 'unspecified'
          }). Please check your prescription or consult your doctor or pharmacist.`,
          contextState: { lastMedicineIds: [targetMed.id] },
        };
      }
      return {
        intent: 'medicine_dates',
        answer: `${targetMed.medicineName} started on ${targetMed.startDate || 'unspecified'}${
          targetMed.endDate ? ` and ends on ${targetMed.endDate}` : ' with no saved end date'
        }.`,
        contextState: { lastMedicineIds: [targetMed.id] },
      };
    }

    // General summary for targetMed
    const times = (targetMed.reminderTimes || []).map(formatTime12h).join(', ');
    return {
      intent: 'medicine_summary',
      answer: `${targetMed.medicineName}: ${targetMed.dosage}, ${targetMed.frequency}${
        times ? ` (${times})` : ''
      }. Status: ${targetMed.status}.${
        targetMed.instructions ? ` Instructions: ${targetMed.instructions}.` : ''
      }`,
      contextState: { lastMedicineIds: [targetMed.id] },
    };
  }

  return {
    intent: 'not_found',
    answer: FALLBACK_NOT_FOUND,
    contextState,
  };
}

function buildMinimalGroundingPayload(context) {
  return {
    todayDate: context.todayStr,
    currentTime: context.nowTimeStr,
    timeZone: context.timeZone,
    medicines: context.medicines.map((m) => ({
      name: m.medicineName,
      dosage: m.dosage,
      frequency: m.frequency,
      startDate: m.startDate || null,
      endDate: m.endDate || null,
      instructions: m.instructions || m.foodTiming || null,
      status: m.status,
      stockQuantity: m.stockQuantity ?? null,
      lowStockThreshold: m.lowStockThreshold ?? null,
    })),
    todaySchedule: context.todaySlots,
    tomorrowSchedule: context.tomorrowSlots,
    nextScheduledMedicine: context.nextMedicine,
    dailyAdherence: context.dailyAdherence,
    weeklyAdherence: context.weeklyAdherence,
  };
}

function validateGeneratedResponse(text) {
  if (!text || typeof text !== 'string' || !text.trim()) return false;
  const lower = text.toLowerCase();
  // Block any response that attempts to prescribe or alter dosage
  if (
    /\b(you should take two|increase your dose to|double your dose|stop taking your prescribed|i prescribe)\b/.test(
      lower
    )
  ) {
    return false;
  }
  return true;
}

async function tryExternalAiProvider({ question, context, recentMessages }) {
  const provider = (process.env.AI_PROVIDER || '').toLowerCase();
  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  const useGemini = (provider === 'gemini' || (!provider && geminiKey)) && Boolean(geminiKey);
  const useOpenAi =
    !useGemini && (provider === 'openai' || (!provider && openaiKey)) && Boolean(openaiKey);

  if (!useGemini && !useOpenAi) {
    return null;
  }

  const grounding = buildMinimalGroundingPayload(context);
  const systemPrompt = [
    'You are MediTrack AI Assistant, a careful personal medication companion.',
    'STRICT RULES:',
    '1. Answer ONLY using the verified medication records JSON provided below. Never invent medicine names, dosages, frequencies, times, dates, or instructions.',
    `2. If the requested info is not in the records, respond with: "${FALLBACK_NOT_FOUND}"`,
    '3. Never prescribe new medicines, never suggest changing dosages, never suggest stopping prescribed medicines, and never diagnose conditions.',
    '4. Keep responses concise, accurate, and easy to read.',
    '',
    `VERIFIED USER RECORDS JSON:\n${JSON.stringify(grounding)}`,
  ].join('\n');

  const history = (recentMessages || []).slice(-6).map((m) => ({
    role: m.sender === 'user' ? 'user' : 'assistant',
    content: m.message_content,
  }));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    if (useGemini) {
      const model = process.env.AI_MODEL || 'gemini-2.0-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(geminiKey)}`;

      const contents = [
        ...history.map((h) => ({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: h.content }],
        })),
        { role: 'user', parts: [{ text: question }] },
      ];

      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: { temperature: 0.2, maxOutputTokens: 450 },
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return validateGeneratedResponse(text) ? { text, engine: `gemini:${model}` } : null;
    }

    if (useOpenAi) {
      const model = process.env.AI_MODEL || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_tokens: 450,
          messages: [
            { role: 'system', content: systemPrompt },
            ...history,
            { role: 'user', content: question },
          ],
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content?.trim();
      return validateGeneratedResponse(text) ? { text, engine: `openai:${model}` } : null;
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }

  return null;
}

export async function generateAssistantReply({
  question,
  snapshot,
  contextState = null,
  recentMessages = [],
}) {
  const cleanQuestion = String(question || '').trim();
  if (!cleanQuestion) {
    throw new Error('Please enter a question before sending.');
  }

  // 1. Strict Medical Safety Gate (runs before any AI or record lookup)
  const safety = checkMedicalSafety(cleanQuestion);
  if (safety.blocked) {
    return {
      answer: safety.answer,
      intent: safety.intent,
      engine: 'medical-safety-guard',
      contextState,
    };
  }

  // 2. Build live grounded medication context from authenticated user's records
  const context = buildMedicationContext(snapshot);

  // 3. Always run deterministic rule-based intent & context resolver first
  //    (updates contextState accurately and acts as reliable grounded fallback)
  const ruleResult = answerWithGroundedRules({
    question: cleanQuestion,
    context,
    contextState,
  });

  // 4. If an external AI provider key is configured on backend and user has records,
  //    optionally enhance response while still enforcing safety/grounding validation
  if (context.medicines.length > 0) {
    const aiResult = await tryExternalAiProvider({
      question: cleanQuestion,
      context,
      recentMessages,
    });
    if (aiResult) {
      return {
        answer: aiResult.text,
        intent: ruleResult.intent,
        engine: aiResult.engine,
        contextState: ruleResult.contextState,
      };
    }
  }

  return {
    answer: ruleResult.answer,
    intent: ruleResult.intent,
    engine: 'grounded-rules',
    contextState: ruleResult.contextState,
  };
}
