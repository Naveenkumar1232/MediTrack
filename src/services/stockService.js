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
import { db } from '../config/firebase';

export function subscribeToStockHistory(userId, callback) {
  const q = query(
    collection(db, 'stockHistory'),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function updateMedicineStock({
  userId,
  medicineId,
  newQuantity,
  reason = 'Manual stock update',
}) {
  const safeQty = Math.max(0, Number(newQuantity) || 0);
  const medRef = doc(db, 'medicines', medicineId);

  await runTransaction(db, async (transaction) => {
    const medSnap = await transaction.get(medRef);
    if (!medSnap.exists()) throw new Error('Medicine not found.');

    const medData = medSnap.data();
    const prevQty = Math.max(0, Number(medData.stockQuantity) || 0);
    const delta = safeQty - prevQty;

    transaction.update(medRef, {
      stockQuantity: safeQty,
      updatedAt: serverTimestamp(),
    });

    const histRef = doc(collection(db, 'stockHistory'));
    transaction.set(histRef, {
      historyId: histRef.id,
      userId,
      medicineId,
      medicineName: medData.medicineName,
      quantityChanged: delta,
      reason,
      createdAt: serverTimestamp(),
    });
  });
}
