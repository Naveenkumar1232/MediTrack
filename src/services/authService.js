import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  updatePassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
} from 'firebase/auth';
import { auth, googleProvider, isDemoMode } from '../config/firebase';
import { createUserProfileIfNotExists } from './userService';

async function apiJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });
  } catch {
    throw new Error('Cannot reach the MediTrack backend API. Start it with npm run dev:mail.');
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    throw new Error('Backend server returned an invalid response.');
  }

  if (!response.ok) {
    throw new Error(data.error || 'Authentication request failed.');
  }
  return data;
}

export async function fetchBackendSession() {
  try {
    const data = await apiJson('/api/auth/me', { method: 'GET' });
    return data.user || null;
  } catch {
    return null;
  }
}

export async function syncDemoBackendSession() {
  const data = await apiJson('/api/auth/demo-sync', { method: 'POST', body: '{}' });
  return data.user;
}

export async function registerLocalAccount({ name, email, password }) {
  const data = await apiJson('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ fullName: name, email, password }),
  });
  window.localStorage.removeItem('meditrack_demo_session');
  if (data.user?.userId) {
    window.localStorage.setItem('meditrack_active_uid', data.user.userId);
  }
  return data.user;
}

export async function loginLocalAccount({ email, password }) {
  const data = await apiJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (email.trim().toLowerCase() === 'demo@meditrack.app') {
    window.localStorage.setItem('meditrack_demo_session', 'true');
  } else {
    window.localStorage.removeItem('meditrack_demo_session');
  }
  if (data.user?.userId) {
    window.localStorage.setItem('meditrack_active_uid', data.user.userId);
  }
  return data.user;
}

export async function registerWithEmail({ name, email, password }) {
  if (isDemoMode) {
    return registerLocalAccount({ name, email, password });
  }
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(cred.user, { displayName: name });
  await createUserProfileIfNotExists(cred.user, { fullName: name });
  return cred.user;
}

export async function loginWithEmail({ email, password }) {
  if (isDemoMode) {
    return loginLocalAccount({ email, password });
  }
  const cred = await signInWithEmailAndPassword(auth, email, password);
  await createUserProfileIfNotExists(cred.user);
  return cred.user;
}

export async function loginWithGoogle() {
  const cred = await signInWithPopup(auth, googleProvider);
  await createUserProfileIfNotExists(cred.user);
  return cred.user;
}

export async function sendPasswordReset(email) {
  await sendPasswordResetEmail(auth, email);
}

export async function logoutUser() {
  if (isDemoMode) {
    window.localStorage.removeItem('meditrack_demo_session');
    window.localStorage.removeItem('meditrack_active_uid');
    try {
      await apiJson('/api/auth/logout', { method: 'POST', body: '{}' });
    } catch {
      // Ignore network errors during logout cleanup
    }
    window.location.assign('/login');
    return;
  }
  await signOut(auth);
}

export async function changeUserPassword({ currentPassword, newPassword }) {
  const user = auth.currentUser;
  if (!user || !user.email) throw new Error('No authenticated user found.');
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

export async function deleteCurrentAccount(currentPassword) {
  const user = auth.currentUser;
  if (!user) throw new Error('No authenticated user found.');
  if (currentPassword && user.email) {
    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
  }
  await deleteUser(user);
}
