import {
  collection,
  doc,
  query,
  where,
  orderBy,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { db, isDemoMode } from '../config/firebase';
import { getDemoData, saveDemoData } from './demoDataService';
import { buildDoseRecordId, getLocalTimeString } from '../utils/dateUtils';
import {
  notifyCaregiversOfMissedDose,
  syncPatientSnapshotToBackend,
} from './caregiverService';

export function subscribeToDoseRecords(userId, callback) {
  const q = query(
    collection(db, 'doseRecords'),
    where('userId', '==', userId),
    orderBy('doseDate', 'desc')
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

/**
 * Idempotently records a dose action ('taken' | 'missed' | 'skipped').
 * Uses a deterministic record ID + Firestore transaction to prevent duplicate records
 * and prevent double-decrementing stock when clicked multiple times.
 */
export async function recordDoseAction({
  userId,
  medicineId,
  medicineName,
  dosage,
  doseDate,
  scheduledTime,
  status,
  notes = '',
  timeZone,
}) {
  if (isDemoMode) {
    const data = getDemoData();
    const existing = data.doseRecords.find(
      (record) =>
        record.medicineId === medicineId &&
        record.doseDate === doseDate &&
        record.scheduledTime === scheduledTime
    );
    if (existing?.status === status) return;

    const medicine = data.medicines.find((item) => item.id === medicineId);
    if (!medicine) throw new Error('Medicine no longer exists.');
    const previousStatus = existing?.status;
    const actualTakenTime =
      status === 'taken' ? getLocalTimeString(new Date(), timeZone) : null;
    const record = {
      id: existing?.id || buildDoseRecordId(userId, medicineId, doseDate, scheduledTime),
      recordId: existing?.recordId || buildDoseRecordId(userId, medicineId, doseDate, scheduledTime),
      userId,
      medicineId,
      medicineName: medicineName || medicine.medicineName,
      dosage: dosage || medicine.dosage,
      scheduledTime,
      actualTakenTime,
      doseDate,
      status,
      notes,
      updatedAt: new Date().toISOString(),
      createdAt: existing?.createdAt || new Date().toISOString(),
    };

    if (existing) {
      data.doseRecords = data.doseRecords.map((item) =>
        item.id === existing.id ? record : item
      );
    } else {
      data.doseRecords.unshift(record);
    }

    const doseQuantity = Math.max(1, Number(medicine.doseQuantity) || 1);
    if (status === 'taken' && previousStatus !== 'taken') {
      medicine.stockQuantity = Math.max(0, Number(medicine.stockQuantity) - doseQuantity);
      data.stockHistory.unshift({
        id: `demo-stock-${crypto.randomUUID()}`,
        userId,
        medicineId,
        medicineName: medicine.medicineName,
        quantityChanged: -doseQuantity,
        reason: `Dose taken (${doseDate} ${scheduledTime})`,
        createdAt: new Date().toISOString(),
      });
    } else if (previousStatus === 'taken' && status !== 'taken') {
      medicine.stockQuantity = Number(medicine.stockQuantity || 0) + doseQuantity;
      data.stockHistory.unshift({
        id: `demo-stock-${crypto.randomUUID()}`,
        userId,
        medicineId,
        medicineName: medicine.medicineName,
        quantityChanged: doseQuantity,
        reason: `Dose status changed to ${status}`,
        createdAt: new Date().toISOString(),
      });
    }

    if (status === 'missed' || status === 'skipped') {
      const notificationId = `demo-notification-${crypto.randomUUID()}`;
      data.notifications.unshift({
        id: notificationId,
        notificationId,
        userId,
        title: status === 'missed' ? `Missed dose: ${medicine.medicineName}` : `Dose skipped: ${medicine.medicineName}`,
        message: notes || `${medicine.dosage} scheduled at ${scheduledTime}.`,
        type: status === 'missed' ? 'missed_dose' : 'skipped_dose',
        isRead: false,
        createdAt: new Date().toISOString(),
      });
    }

    saveDemoData(data);
    syncPatientSnapshotToBackend({
      medicines: data.medicines,
      reminders: data.reminders,
      doseRecords: data.doseRecords,
    }).catch(() => {});
    if (status === 'missed') {
      notifyCaregiversOfMissedDose({
        medicineId,
        medicineName: medicine.medicineName,
        dosage: medicine.dosage,
        doseDate,
        scheduledTime,
        missedAt: new Date().toISOString(),
      }).catch(() => {});
    }
    return;
  }

  const recordId = buildDoseRecordId(userId, medicineId, doseDate, scheduledTime);
  const recordRef = doc(db, 'doseRecords', recordId);
  const medRef = doc(db, 'medicines', medicineId);
  const actualTakenTime = status === 'taken' ? getLocalTimeString(new Date(), timeZone) : null;

  await runTransaction(db, async (transaction) => {
    const existingSnap = await transaction.get(recordRef);
    const medSnap = await transaction.get(medRef);

    const prevStatus = existingSnap.exists() ? existingSnap.data().status : null;

    // Prevent duplicate identical writes
    if (prevStatus === status) {
      return;
    }

    transaction.set(
      recordRef,
      {
        recordId,
        userId,
        medicineId,
        medicineName: medicineName || (medSnap.exists() ? medSnap.data().medicineName : ''),
        dosage: dosage || (medSnap.exists() ? medSnap.data().dosage : ''),
        scheduledTime,
        actualTakenTime,
        doseDate,
        status,
        notes,
        updatedAt: serverTimestamp(),
        ...(existingSnap.exists() ? {} : { createdAt: serverTimestamp() }),
      },
      { merge: true }
    );

    if (medSnap.exists()) {
      const medData = medSnap.data();
      const currentStock = Math.max(0, Number(medData.stockQuantity) || 0);
      const lowThreshold = Math.max(0, Number(medData.lowStockThreshold) || 0);

      // Decrement stock only when transitioning INTO 'taken' from a non-taken state
      if (status === 'taken' && prevStatus !== 'taken' && currentStock > 0) {
        const newStock = Math.max(0, currentStock - 1);
        transaction.update(medRef, {
          stockQuantity: newStock,
          updatedAt: serverTimestamp(),
        });

        const histRef = doc(collection(db, 'stockHistory'));
        transaction.set(histRef, {
          historyId: histRef.id,
          userId,
          medicineId,
          medicineName: medData.medicineName,
          quantityChanged: -1,
          reason: `Dose taken (${doseDate} ${scheduledTime})`,
          createdAt: serverTimestamp(),
        });

        if (newStock <= lowThreshold) {
          const lowNotifId = `low_${userId}_${medicineId}_${doseDate}`;
          const lowNotifRef = doc(db, 'notifications', lowNotifId);
          transaction.set(
            lowNotifRef,
            {
              notificationId: lowNotifId,
              userId,
              medicineId,
              medicineName: medData.medicineName,
              title: `Low stock: ${medData.medicineName}`,
              message:
                newStock === 0
                  ? `${medData.medicineName} is out of stock. Please refill immediately.`
                  : `Only ${newStock} ${medData.dosage || 'doses'} left for ${medData.medicineName}. Time to refill.`,
              type: newStock === 0 ? 'refill' : 'low_stock',
              isRead: false,
              createdAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      }

      // Restore 1 unit if transitioning FROM 'taken' to 'skipped'/'missed'
      if (prevStatus === 'taken' && status !== 'taken') {
        const restoredStock = currentStock + 1;
        transaction.update(medRef, {
          stockQuantity: restoredStock,
          updatedAt: serverTimestamp(),
        });

        const histRef = doc(collection(db, 'stockHistory'));
        transaction.set(histRef, {
          historyId: histRef.id,
          userId,
          medicineId,
          medicineName: medData.medicineName,
          quantityChanged: 1,
          reason: `Dose status changed from taken to ${status}`,
          createdAt: serverTimestamp(),
        });
      }
    }

    if (status === 'missed') {
      const missedNotifId = `missed_${userId}_${medicineId}_${doseDate}_${scheduledTime.replace(':', '')}`;
      const missedNotifRef = doc(db, 'notifications', missedNotifId);
      transaction.set(
        missedNotifRef,
        {
          notificationId: missedNotifId,
          userId,
          medicineId,
          medicineName: medicineName || '',
          dosage: dosage || '',
          scheduledTime,
          doseDate,
          title: `Missed dose: ${medicineName || 'Medicine'}`,
          message: `You missed your ${scheduledTime} dose of ${medicineName || 'medicine'}.`,
          type: 'missed_dose',
          isRead: false,
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  });
}
