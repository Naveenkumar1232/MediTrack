const { onSchedule } = require('firebase-functions/v2/scheduler');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();
const db = getFirestore();
const messaging = getMessaging();

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Formats a Date into { dateStr: 'YYYY-MM-DD', timeStr: 'HH:mm', dayName: 'Mon' }
 * in the user's configured IANA timezone.
 */
function getZonedParts(date, timeZone = 'UTC') {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      weekday: 'short',
    });
    const parts = formatter.formatToParts(date);
    const map = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }
    const hour = map.hour === '24' ? '00' : map.hour;
    return {
      dateStr: `${map.year}-${map.month}-${map.day}`,
      timeStr: `${hour}:${map.minute}`,
      dayName: map.weekday,
    };
  } catch {
    const iso = date.toISOString();
    return {
      dateStr: iso.slice(0, 10),
      timeStr: iso.slice(11, 16),
      dayName: WEEKDAYS[date.getUTCDay()],
    };
  }
}

/**
 * Scheduled every 5 minutes to process due reminders and send FCM push notifications
 * when users have granted notification permission and registered an FCM token.
 */
exports.processMedicationReminders = onSchedule('every 5 minutes', async () => {
  const now = new Date();
  const remindersSnap = await db
    .collection('reminders')
    .where('isActive', '==', true)
    .get();

  if (remindersSnap.empty) return;

  const userCache = new Map();
  const medCache = new Map();

  for (const reminderDoc of remindersSnap.docs) {
    const reminder = reminderDoc.data();
    const { userId, medicineId, reminderTime, repeatDays = [] } = reminder;

    if (!userCache.has(userId)) {
      const userSnap = await db.collection('users').doc(userId).get();
      userCache.set(userId, userSnap.exists ? userSnap.data() : null);
    }
    const user = userCache.get(userId);
    if (!user) continue;

    if (!medCache.has(medicineId)) {
      const medSnap = await db.collection('medicines').doc(medicineId).get();
      medCache.set(medicineId, medSnap.exists ? medSnap.data() : null);
    }
    const medicine = medCache.get(medicineId);
    if (!medicine || medicine.status !== 'active') continue;

    const tz = user.timezone || 'UTC';
    const { dateStr, timeStr, dayName } = getZonedParts(now, tz);

    if (repeatDays.length > 0 && !repeatDays.includes(dayName)) continue;
    if (medicine.startDate && dateStr < medicine.startDate) continue;
    if (medicine.endDate && dateStr > medicine.endDate) continue;

    // Check if current time is within [reminderTime, reminderTime + 5 mins)
    const [rH, rM] = reminderTime.split(':').map(Number);
    const [cH, cM] = timeStr.split(':').map(Number);
    const diffMinutes = (cH * 60 + cM) - (rH * 60 + rM);

    if (diffMinutes >= 0 && diffMinutes < 5) {
      const notifId = `due_${userId}_${medicineId}_${dateStr}_${reminderTime.replace(':', '')}`;
      const notifRef = db.collection('notifications').doc(notifId);
      const existing = await notifRef.get();

      if (!existing.exists) {
        const title = `Time for ${medicine.medicineName}`;
        const message = `Take ${medicine.dosage} scheduled at ${reminderTime}.`;

        await notifRef.set({
          notificationId: notifId,
          userId,
          medicineId,
          medicineName: medicine.medicineName,
          dosage: medicine.dosage,
          scheduledTime: reminderTime,
          doseDate: dateStr,
          title,
          message,
          type: 'dose_due',
          isRead: false,
          createdAt: FieldValue.serverTimestamp(),
        });

        if (user.fcmToken && user.notificationPreferences?.pushEnabled !== false) {
          try {
            await messaging.send({
              token: user.fcmToken,
              notification: { title, body: message },
              data: { medicineId, doseDate: dateStr, scheduledTime: reminderTime },
            });
          } catch (err) {
            console.error('FCM send error:', err.message);
          }
        }
      }
    }
  }
});
