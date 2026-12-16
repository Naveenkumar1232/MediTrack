import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  getDocs,
  query,
  where,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';
import { db, isDemoMode } from '../config/firebase';
import { getDemoData } from './demoDataService';
import { readStoredData, writeStoredData } from './localStorageService';

function subscribeToLocalCaregivers(filter, callback) {
  const refresh = () => callback(readStoredData('caregivers', []).filter(filter));
  refresh();
  window.addEventListener('meditrack-local-data-changed', refresh);
  window.addEventListener('storage', refresh);
  return () => {
    window.removeEventListener('meditrack-local-data-changed', refresh);
    window.removeEventListener('storage', refresh);
  };
}

export function subscribeToCaregivers(patientUserId, callback) {
  if (isDemoMode) {
    return subscribeToLocalCaregivers(
      (invite) => invite.patientUserId === patientUserId,
      callback
    );
  }
  const q = query(
    collection(db, 'caregivers'),
    where('patientUserId', '==', patientUserId)
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export function subscribeToSharedPatients(caregiverEmail, callback) {
  if (!caregiverEmail) {
    callback([]);
    return () => {};
  }
  if (isDemoMode) {
    return subscribeToLocalCaregivers(
      (invite) => invite.caregiverEmail === caregiverEmail.toLowerCase(),
      callback
    );
  }
  const q = query(
    collection(db, 'caregivers'),
    where('caregiverEmail', '==', caregiverEmail.toLowerCase())
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  });
}

export async function inviteCaregiver({
  patientUserId,
  patientName,
  patientEmail,
  caregiverEmail,
  caregiverName = '',
  permissions = { viewAdherence: true, missedDoseAlerts: true },
}) {
  const emailLower = caregiverEmail.trim().toLowerCase();
  if (emailLower === (patientEmail || '').toLowerCase()) {
    throw new Error('You cannot invite your own email as a caregiver.');
  }

  const caregiverId = `${patientUserId}_${emailLower}`;
  if (isDemoMode) {
    const caregivers = readStoredData('caregivers', []);
    const existing = caregivers.find((item) => item.id === caregiverId);
    if (existing) throw new Error('This caregiver has already been invited.');
    caregivers.unshift({
      id: caregiverId,
      caregiverId,
      patientUserId,
      patientName: patientName || 'Patient',
      patientEmail: (patientEmail || '').toLowerCase(),
      caregiverEmail: emailLower,
      caregiverName: caregiverName.trim(),
      caregiverUserId: '',
      permissions,
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    writeStoredData('caregivers', caregivers);
    return caregiverId;
  }

  const ref = doc(db, 'caregivers', caregiverId);

  await setDoc(ref, {
    caregiverId,
    patientUserId,
    patientName: patientName || 'Patient',
    patientEmail: (patientEmail || '').toLowerCase(),
    caregiverEmail: emailLower,
    caregiverName: caregiverName.trim(),
    caregiverUserId: '',
    permissions,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return caregiverId;
}

export async function acceptCaregiverInvite(caregiverId, caregiverUserId, caregiverName) {
  if (isDemoMode) {
    const caregivers = readStoredData('caregivers', []);
    const invite = caregivers.find((item) => item.id === caregiverId);
    if (!invite) throw new Error('Caregiver invitation no longer exists.');
    writeStoredData(
      'caregivers',
      caregivers.map((item) =>
        item.id === caregiverId
          ? {
              ...item,
              status: 'active',
              caregiverUserId,
              ...(caregiverName ? { caregiverName } : {}),
              updatedAt: new Date().toISOString(),
            }
          : item
      )
    );
    return;
  }
  await updateDoc(doc(db, 'caregivers', caregiverId), {
    status: 'active',
    caregiverUserId,
    ...(caregiverName ? { caregiverName } : {}),
    updatedAt: serverTimestamp(),
  });
}

export async function updateCaregiverPermissions(caregiverId, permissions) {
  if (isDemoMode) {
    const caregivers = readStoredData('caregivers', []);
    if (!caregivers.some((item) => item.id === caregiverId)) {
      throw new Error('Caregiver invitation no longer exists.');
    }
    writeStoredData(
      'caregivers',
      caregivers.map((item) =>
        item.id === caregiverId
          ? { ...item, permissions, updatedAt: new Date().toISOString() }
          : item
      )
    );
    return;
  }
  await updateDoc(doc(db, 'caregivers', caregiverId), {
    permissions,
    updatedAt: serverTimestamp(),
  });
}

export async function revokeCaregiverAccess(caregiverId) {
  if (isDemoMode) {
    writeStoredData(
      'caregivers',
      readStoredData('caregivers', []).filter((item) => item.id !== caregiverId)
    );
    return;
  }
  await deleteDoc(doc(db, 'caregivers', caregiverId));
}

export async function fetchAuthorizedPatientData(patientUserId, caregiverEmail = '') {
  if (isDemoMode) {
    const invitation = readStoredData('caregivers', []).find(
      (item) =>
        item.patientUserId === patientUserId &&
        item.caregiverEmail === caregiverEmail.toLowerCase() &&
        item.status === 'active'
    );
    if (!invitation) throw new Error('No active caregiver authorization found.');
    const data = getDemoData();
    return {
      patient: {
        uid: patientUserId,
        fullName: invitation.patientName,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      },
      medicines: data.medicines,
      doseRecords: data.doseRecords,
      reminders: data.reminders,
      missedAlerts: data.notifications.filter((item) => item.type === 'missed_dose'),
    };
  }

  const [userSnap, medsSnap, dosesSnap, remsSnap, missedNotifsSnap] = await Promise.all([
    getDoc(doc(db, 'users', patientUserId)),
    getDocs(query(collection(db, 'medicines'), where('userId', '==', patientUserId))),
    getDocs(query(collection(db, 'doseRecords'), where('userId', '==', patientUserId))),
    getDocs(query(collection(db, 'reminders'), where('userId', '==', patientUserId))),
    getDocs(
      query(
        collection(db, 'notifications'),
        where('userId', '==', patientUserId),
        where('type', '==', 'missed_dose')
      )
    ),
  ]);

  return {
    patient: userSnap.exists() ? { id: userSnap.id, ...userSnap.data() } : null,
    medicines: medsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    doseRecords: dosesSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    reminders: remsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
    missedAlerts: missedNotifsSnap.docs.map((d) => ({ id: d.id, ...d.data() })),
  };
}
