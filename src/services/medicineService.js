import {
  collection,
  doc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import { db, isDemoMode } from '../config/firebase';
import { getDemoData, saveDemoData } from './demoDataService';
import { WEEKDAYS } from '../utils/dateUtils';

export function subscribeToMedicines(userId, callback) {
  const q = query(
    collection(db, 'medicines'),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function addMedicine(userId, medicineData) {
  if (isDemoMode) {
    const data = getDemoData();
    const medicineId = `demo-med-${crypto.randomUUID()}`;
    const stockQty = Math.max(0, Number(medicineData.stockQuantity) || 0);
    const lowThreshold = Math.max(0, Number(medicineData.lowStockThreshold) || 5);
    const medicine = {
      id: medicineId,
      medicineId,
      userId,
      medicineName: medicineData.medicineName.trim(),
      category: medicineData.category,
      dosage: `${medicineData.dosageAmount} ${medicineData.dosageUnit}`.trim(),
      dosageAmount: String(medicineData.dosageAmount),
      dosageUnit: medicineData.dosageUnit,
      frequency: medicineData.frequency,
      reminderTimes: medicineData.reminderTimes || ['08:00'],
      repeatDays: medicineData.repeatDays?.length ? medicineData.repeatDays : WEEKDAYS,
      startDate: medicineData.startDate,
      endDate: medicineData.endDate || '',
      foodTiming: medicineData.foodTiming || 'After food',
      instructions: [medicineData.foodTiming, medicineData.additionalInstructions]
        .filter(Boolean)
        .join(' • '),
      additionalInstructions: medicineData.additionalInstructions || '',
      stockQuantity: stockQty,
      lowStockThreshold: lowThreshold,
      doseQuantity: Math.max(1, Number(medicineData.doseQuantity) || 1),
      alarmRingtone: medicineData.alarmRingtone || 'default',
      snoozeDuration: Number(medicineData.snoozeDuration) || 5,
      status: 'active',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    data.medicines.unshift(medicine);
    for (const time of medicine.reminderTimes) {
      const reminderId = `demo-rem-${crypto.randomUUID()}`;
      data.reminders.push({
        id: reminderId,
        reminderId,
        userId,
        medicineId,
        medicineName: medicine.medicineName,
        dosage: medicine.dosage,
        reminderTime: time,
        repeatDays: medicine.repeatDays,
        isActive: true,
        createdAt: new Date().toISOString(),
      });
    }
    if (stockQty > 0) {
      data.stockHistory.push({
        id: `demo-stock-${crypto.randomUUID()}`,
        userId,
        medicineId,
        medicineName: medicine.medicineName,
        quantityChanged: stockQty,
        reason: 'Initial stock added',
        createdAt: new Date().toISOString(),
      });
    }
    saveDemoData(data);
    return medicineId;
  }

  const medRef = doc(collection(db, 'medicines'));
  const medicineId = medRef.id;
  const stockQty = Math.max(0, Number(medicineData.stockQuantity) || 0);
  const lowThreshold = Math.max(0, Number(medicineData.lowStockThreshold) || 5);

  const payload = {
    medicineId,
    userId,
    medicineName: medicineData.medicineName.trim(),
    category: medicineData.category,
    dosage: `${medicineData.dosageAmount} ${medicineData.dosageUnit}`.trim(),
    dosageAmount: String(medicineData.dosageAmount),
    dosageUnit: medicineData.dosageUnit,
    frequency: medicineData.frequency,
    reminderTimes: medicineData.reminderTimes || ['08:00'],
    repeatDays: medicineData.repeatDays?.length ? medicineData.repeatDays : WEEKDAYS,
    startDate: medicineData.startDate,
    endDate: medicineData.endDate || '',
    foodTiming: medicineData.foodTiming || 'After food',
    instructions: [medicineData.foodTiming, medicineData.additionalInstructions]
      .filter(Boolean)
      .join(' • '),
    additionalInstructions: medicineData.additionalInstructions || '',
    stockQuantity: stockQty,
    lowStockThreshold: lowThreshold,
    doseQuantity: Math.max(1, Number(medicineData.doseQuantity) || 1),
    alarmRingtone: medicineData.alarmRingtone || 'default',
    snoozeDuration: Number(medicineData.snoozeDuration) || 5,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(medRef, payload);

  // Create reminder documents for each reminderTime
  for (const time of payload.reminderTimes) {
    const remRef = doc(collection(db, 'reminders'));
    batch.set(remRef, {
      reminderId: remRef.id,
      userId,
      medicineId,
      medicineName: payload.medicineName,
      dosage: payload.dosage,
      reminderTime: time,
      repeatDays: payload.repeatDays,
      isActive: true,
      createdAt: serverTimestamp(),
    });
  }

  // Create initial stockHistory entry
  if (stockQty > 0) {
    const histRef = doc(collection(db, 'stockHistory'));
    batch.set(histRef, {
      historyId: histRef.id,
      userId,
      medicineId,
      medicineName: payload.medicineName,
      quantityChanged: stockQty,
      reason: 'Initial stock added',
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return medicineId;
}

export async function updateMedicine(medicineId, updates) {
  if (isDemoMode) {
    const data = getDemoData();
    const medicine = data.medicines.find((item) => item.id === medicineId);
    if (!medicine) throw new Error('Medicine no longer exists.');
    const safeUpdates = { ...updates, updatedAt: new Date().toISOString() };
    if (safeUpdates.stockQuantity !== undefined) {
      safeUpdates.stockQuantity = Math.max(0, Number(safeUpdates.stockQuantity));
    }
    Object.assign(medicine, safeUpdates);
    data.reminders = data.reminders.map((reminder) =>
      reminder.medicineId === medicineId
        ? {
            ...reminder,
            medicineName: medicine.medicineName,
            dosage: medicine.dosage,
            repeatDays: medicine.repeatDays,
            isActive:
              !Array.isArray(safeUpdates.reminderTimes) ||
              safeUpdates.reminderTimes.includes(reminder.reminderTime),
          }
        : reminder
    );
    if (Array.isArray(safeUpdates.reminderTimes)) {
      for (const reminderTime of safeUpdates.reminderTimes) {
        const existingReminder = data.reminders.find(
          (reminder) =>
            reminder.medicineId === medicineId &&
            reminder.reminderTime === reminderTime
        );
        if (existingReminder) {
          existingReminder.isActive = true;
        } else {
          data.reminders.push({
            id: `demo-rem-${crypto.randomUUID()}`,
            userId: medicine.userId,
            medicineId,
            medicineName: medicine.medicineName,
            dosage: medicine.dosage,
            reminderTime,
            repeatDays: medicine.repeatDays,
            isActive: true,
            createdAt: new Date().toISOString(),
          });
        }
      }
    }
    saveDemoData(data);
    return;
  }

  const medRef = doc(db, 'medicines', medicineId);
  const safeUpdates = { ...updates, updatedAt: serverTimestamp() };
  if (safeUpdates.stockQuantity !== undefined) {
    safeUpdates.stockQuantity = Math.max(0, Number(safeUpdates.stockQuantity));
  }
  await updateDoc(medRef, safeUpdates);
}

export async function deleteMedicine(userId, medicineId) {
  if (isDemoMode) {
    const data = getDemoData();
    data.medicines = data.medicines.filter((medicine) => medicine.id !== medicineId);
    data.reminders = data.reminders.filter((reminder) => reminder.medicineId !== medicineId);
    data.alarmSettings.snoozes = data.alarmSettings.snoozes.filter(
      (snooze) => snooze.alarm.medicineId !== medicineId
    );
    if (data.alarmSettings.activeAlarm?.medicineId === medicineId) {
      data.alarmSettings.activeAlarm = null;
    }
    saveDemoData(data);
    return;
  }

  const batch = writeBatch(db);
  batch.delete(doc(db, 'medicines', medicineId));

  // Clean up associated reminders
  const remSnap = await getDocs(
    query(
      collection(db, 'reminders'),
      where('userId', '==', userId),
      where('medicineId', '==', medicineId)
    )
  );
  remSnap.forEach((d) => batch.delete(d.ref));

  await batch.commit();
}
