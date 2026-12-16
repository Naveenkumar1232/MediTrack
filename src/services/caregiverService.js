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

async function apiRequest(url, options = {}) {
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
    const err = new Error(data.error || 'Caregiver request failed.');
    err.status = response.status;
    throw err;
  }
  return data;
}

// --- BACKEND CAREGIVER APIS (LOCAL/SERVER PERSISTENCE) ---

export async function fetchPatientCaregivers() {
  return apiRequest('/api/caregivers', { method: 'GET' });
}

export async function createCaregiverInvite({
  patientName,
  caregiverName = '',
  caregiverEmail,
  permissions = { viewAdherence: true, missedDoseAlerts: true },
}) {
  return apiRequest('/api/caregivers/invite', {
    method: 'POST',
    body: JSON.stringify({
      patientName,
      caregiverName,
      caregiverEmail,
      permissions,
    }),
  });
}

export async function resendCaregiverInvite(invitationId) {
  return apiRequest(`/api/caregivers/${encodeURIComponent(invitationId)}/resend`, {
    method: 'POST',
    body: '{}',
  });
}

export async function updateBackendCaregiverPermissions(invitationId, permissions) {
  return apiRequest(`/api/caregivers/${encodeURIComponent(invitationId)}/permissions`, {
    method: 'PATCH',
    body: JSON.stringify({ permissions }),
  });
}

export async function removeBackendCaregiver(invitationId) {
  return apiRequest(`/api/caregivers/${encodeURIComponent(invitationId)}`, {
    method: 'DELETE',
  });
}

export async function validateCaregiverInviteToken(token) {
  return apiRequest(`/api/caregivers/invite/validate?token=${encodeURIComponent(token)}`, {
    method: 'GET',
  });
}

export async function respondToCaregiverInviteToken({ token, action }) {
  return apiRequest('/api/caregivers/invite/respond', {
    method: 'POST',
    body: JSON.stringify({ token, action }),
  });
}

export async function fetchCaregiverDashboardData() {
  return apiRequest('/api/caregiver/dashboard', { method: 'GET' });
}

export async function respondToPendingCaregiverInvite({ invitationId, action }) {
  return apiRequest(`/api/caregiver/invitations/${encodeURIComponent(invitationId)}/respond`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
}

export async function markBackendCaregiverNotificationRead(notificationId) {
  return apiRequest(`/api/caregiver/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'POST',
    body: '{}',
  });
}

export async function syncPatientSnapshotToBackend(payload) {
  return apiRequest('/api/patient/sync', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function notifyCaregiversOfMissedDose(payload) {
  return apiRequest('/api/patient/missed-dose', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// --- COMPATIBILITY EXPORTS (FIRESTORE BRANCH IF NON-DEMO MODE IS EVER USED) ---

export function subscribeToCaregivers(patientUserId, callback) {
  if (isDemoMode) {
    let cancelled = false;
    fetchPatientCaregivers()
      .then((res) => {
        if (!cancelled) callback(res.caregivers || []);
      })
      .catch(() => {
        if (!cancelled) callback([]);
      });
    return () => {
      cancelled = true;
    };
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
  if (!caregiverEmail || isDemoMode) {
    callback([]);
    return () => {};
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
  if (isDemoMode) {
    const res = await createCaregiverInvite({
      patientName,
      caregiverName,
      caregiverEmail,
      permissions,
    });
    return res.invitation.id;
  }

  const emailLower = caregiverEmail.trim().toLowerCase();
  if (emailLower === (patientEmail || '').toLowerCase()) {
    throw new Error('You cannot invite your own email as a caregiver.');
  }

  const caregiverId = `${patientUserId}_${emailLower}`;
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
    await respondToPendingCaregiverInvite({ invitationId: caregiverId, action: 'accept' });
    return;
  }
  await updateDoc(doc(db, 'caregivers', caregiverId), {
    status: 'accepted',
    caregiverUserId,
    ...(caregiverName ? { caregiverName } : {}),
    updatedAt: serverTimestamp(),
  });
}

export async function updateCaregiverPermissions(caregiverId, permissions) {
  if (isDemoMode) {
    await updateBackendCaregiverPermissions(caregiverId, permissions);
    return;
  }
  await updateDoc(doc(db, 'caregivers', caregiverId), {
    permissions,
    updatedAt: serverTimestamp(),
  });
}

export async function revokeCaregiverAccess(caregiverId) {
  if (isDemoMode) {
    await removeBackendCaregiver(caregiverId);
    return;
  }
  await deleteDoc(doc(db, 'caregivers', caregiverId));
}

export async function fetchAuthorizedPatientData(patientUserId) {
  if (isDemoMode) {
    const dashboard = await fetchCaregiverDashboardData();
    const match = dashboard.connectedPatients.find(
      (item) => item.patient?.uid === patientUserId
    );
    if (!match) throw new Error('No active caregiver authorization found.');
    return match;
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
