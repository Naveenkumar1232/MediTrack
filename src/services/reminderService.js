import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../config/firebase';

export function subscribeToReminders(userId, callback) {
  const q = query(collection(db, 'reminders'), where('userId', '==', userId));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function addReminder(userId, reminderData) {
  const ref = await addDoc(collection(db, 'reminders'), {
    userId,
    medicineId: reminderData.medicineId,
    medicineName: reminderData.medicineName,
    dosage: reminderData.dosage,
    reminderTime: reminderData.reminderTime,
    repeatDays: reminderData.repeatDays,
    isActive: true,
    createdAt: serverTimestamp(),
  });
  await updateDoc(ref, { reminderId: ref.id });
  return ref.id;
}

export async function updateReminder(reminderId, updates) {
  await updateDoc(doc(db, 'reminders', reminderId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteReminder(reminderId) {
  await deleteDoc(doc(db, 'reminders', reminderId));
}
