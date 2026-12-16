import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { updateProfile } from 'firebase/auth';
import { auth, db, storage } from '../config/firebase';

export async function createUserProfileIfNotExists(user, extra = {}) {
  const userRef = doc(db, 'users', user.uid);
  const snap = await getDoc(userRef);
  if (!snap.exists()) {
    const defaultTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    await setDoc(userRef, {
      uid: user.uid,
      fullName: extra.fullName || user.displayName || '',
      email: (user.email || '').toLowerCase(),
      phone: '',
      age: '',
      photoURL: user.photoURL || '',
      timezone: defaultTz,
      onboardingCompleted: false,
      notificationPreferences: {
        inAppAlerts: true,
        pushEnabled: false,
        soundEnabled: true,
        vibrationEnabled: true,
        quietHoursEnabled: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      },
      caregiverContact: {
        name: '',
        email: '',
        phone: '',
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

export function subscribeToUserProfile(uid, callback) {
  const userRef = doc(db, 'users', uid);
  return onSnapshot(userRef, (snap) => {
    callback(snap.exists() ? { id: snap.id, ...snap.data() } : null);
  });
}

export async function updateUserProfile(uid, data) {
  const userRef = doc(db, 'users', uid);
  await updateDoc(userRef, {
    ...data,
    updatedAt: serverTimestamp(),
  });
  if (data.fullName && auth.currentUser) {
    await updateProfile(auth.currentUser, { displayName: data.fullName });
  }
}

export async function uploadProfilePicture(uid, file) {
  const ext = file.name.split('.').pop() || 'jpg';
  const storageRef = ref(storage, `profilePictures/${uid}/avatar_${Date.now()}.${ext}`);
  await uploadBytes(storageRef, file);
  const downloadURL = await getDownloadURL(storageRef);
  await updateUserProfile(uid, { photoURL: downloadURL });
  if (auth.currentUser) {
    await updateProfile(auth.currentUser, { photoURL: downloadURL });
  }
  return downloadURL;
}

export async function deleteUserProfileDoc(uid) {
  await deleteDoc(doc(db, 'users', uid));
}
