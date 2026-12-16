import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { getToken } from 'firebase/messaging';
import { db, firebaseConfig, getMessagingInstance, isDemoMode } from '../config/firebase';
import { updateUserProfile } from './userService';
import { getDemoData, saveDemoData } from './demoDataService';

export function subscribeToNotifications(userId, callback) {
  const q = query(
    collection(db, 'notifications'),
    where('userId', '==', userId),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function createNotificationIfNotExists(notificationId, data) {
  if (isDemoMode) {
    const stored = getDemoData();
    if (stored.notifications.some((item) => item.id === notificationId)) return;
    stored.notifications.unshift({
      id: notificationId,
      notificationId,
      isRead: false,
      createdAt: new Date().toISOString(),
      ...data,
    });
    saveDemoData(stored);
    return;
  }
  const ref = doc(db, 'notifications', notificationId);
  await setDoc(
    ref,
    {
      notificationId,
      isRead: false,
      createdAt: serverTimestamp(),
      ...data,
    },
    { merge: true }
  );
}

export async function markNotificationRead(notificationId) {
  if (isDemoMode) {
    const data = getDemoData();
    data.notifications = data.notifications.map((item) =>
      item.id === notificationId || item.notificationId === notificationId
        ? { ...item, isRead: true }
        : item
    );
    saveDemoData(data);
    return;
  }
  await updateDoc(doc(db, 'notifications', notificationId), { isRead: true });
}

export async function markAllNotificationsRead(notifications) {
  const unread = notifications.filter((n) => !n.isRead);
  if (unread.length === 0) return;
  if (isDemoMode) {
    const data = getDemoData();
    data.notifications = data.notifications.map((item) => ({ ...item, isRead: true }));
    saveDemoData(data);
    return;
  }
  const batch = writeBatch(db);
  for (const n of unread) {
    batch.update(doc(db, 'notifications', n.id), { isRead: true });
  }
  await batch.commit();
}

export async function deleteNotification(notificationId) {
  if (isDemoMode) {
    const data = getDemoData();
    data.notifications = data.notifications.filter(
      (item) => item.id !== notificationId && item.notificationId !== notificationId
    );
    saveDemoData(data);
    return;
  }
  await deleteDoc(doc(db, 'notifications', notificationId));
}

export async function enableWebPushNotifications(userId) {
  if (!('Notification' in window)) {
    throw new Error('This browser does not support notifications.');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was denied.');
  }

  const messaging = await getMessagingInstance();
  const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;

  if (!messaging || !vapidKey || vapidKey.includes('your_web_push')) {
    await updateUserProfile(userId, {
      'notificationPreferences.pushEnabled': false,
    });
    return {
      configured: false,
      message:
        'Browser permission granted, but VITE_FIREBASE_VAPID_KEY is not configured yet for FCM background push.',
    };
  }

  const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  if (registration.active) {
    registration.active.postMessage({ type: 'INIT_FIREBASE', config: firebaseConfig });
  }

  const token = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: registration,
  });

  if (token) {
    await updateUserProfile(userId, {
      fcmToken: token,
      'notificationPreferences.pushEnabled': true,
    });
    return { configured: true, token };
  }

  throw new Error('Could not obtain FCM registration token.');
}
