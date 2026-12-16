import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'meditrack-db.json');

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const DEFAULT_DB = {
  users: [],
  sessions: [],
  caregiverInvitations: [],
  patientSnapshots: {},
  caregiverNotifications: [],
  chatConversations: [],
  chatMessages: [],
};

let cachedDb = null;

function ensureDbFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT_DB, null, 2), 'utf8');
  }
}

function readDb() {
  if (cachedDb) {
    return cachedDb;
  }
  ensureDbFile();
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    cachedDb = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      caregiverInvitations: Array.isArray(parsed.caregiverInvitations)
        ? parsed.caregiverInvitations
        : [],
      patientSnapshots:
        parsed.patientSnapshots && typeof parsed.patientSnapshots === 'object'
          ? parsed.patientSnapshots
          : {},
      caregiverNotifications: Array.isArray(parsed.caregiverNotifications)
        ? parsed.caregiverNotifications
        : [],
      chatConversations: Array.isArray(parsed.chatConversations)
        ? parsed.chatConversations
        : [],
      chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
    };
    return cachedDb;
  } catch {
    cachedDb = structuredClone(DEFAULT_DB);
    return cachedDb;
  }
}

function writeDb(db) {
  cachedDb = db;
  ensureDbFile();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

function sanitizeUser(user) {
  return {
    userId: user.userId,
    uid: user.userId,
    email: user.email,
    fullName: user.fullName,
    displayName: user.fullName,
    createdAt: user.createdAt,
  };
}

function sanitizeInvitation(inv) {
  const isExpired =
    inv.status === 'pending' && inv.expiresAt && new Date(inv.expiresAt).getTime() < Date.now();
  return {
    id: inv.id,
    caregiverId: inv.id,
    patientUserId: inv.patientUserId,
    patientName: inv.patientName,
    patientEmail: inv.patientEmail,
    caregiverName: inv.caregiverName,
    caregiverEmail: inv.caregiverEmail,
    caregiverUserId: inv.caregiverUserId || '',
    permissions: {
      viewAdherence: inv.permissions?.viewAdherence !== false,
      missedDoseAlerts: inv.permissions?.missedDoseAlerts !== false,
    },
    status: inv.status,
    isExpired,
    expiresAt: inv.expiresAt,
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
    respondedAt: inv.respondedAt || null,
  };
}

export function ensureDemoUser() {
  const db = readDb();
  let demo = db.users.find((u) => u.email === 'demo@meditrack.app');
  if (!demo) {
    const { salt, hash } = hashPassword('Demo@123');
    demo = {
      userId: 'demo-user',
      email: 'demo@meditrack.app',
      fullName: 'Demo User',
      passwordSalt: salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    };
    db.users.push(demo);
    writeDb(db);
  }
  return sanitizeUser(demo);
}

function isValidEmail(email) {
  const emailLower = String(email || '').trim().toLowerCase();
  if (!emailLower || emailLower.length > 254 || emailLower.includes('..')) return false;
  const parts = emailLower.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || local.startsWith('.') || local.endsWith('.')) return false;
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
  if (!domain || domain.startsWith('.') || domain.endsWith('.')) return false;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) return false;
  const tld = domain.split('.').pop();
  return Boolean(tld && tld.length >= 2);
}

export function registerLocalUser({ fullName, email, password }) {
  const emailLower = String(email || '').trim().toLowerCase();
  const nameTrim = String(fullName || '').trim();
  if (nameTrim.length < 2) {
    throw new Error('Full name must be at least 2 characters.');
  }
  if (!isValidEmail(emailLower)) {
    throw new Error('Please enter a valid email address.');
  }
  if (!password || String(password).trim().length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const db = readDb();
  if (db.users.some((u) => u.email === emailLower) || emailLower === 'demo@meditrack.app') {
    throw new Error('An account with this email already exists. Please sign in instead.');
  }

  const { salt, hash } = hashPassword(password);
  const newUser = {
    userId: `user_${crypto.randomUUID()}`,
    email: emailLower,
    fullName: nameTrim,
    passwordSalt: salt,
    passwordHash: hash,
    createdAt: new Date().toISOString(),
  };
  db.users.push(newUser);
  writeDb(db);
  return sanitizeUser(newUser);
}

export function authenticateLocalUser({ email, password }) {
  const emailLower = String(email || '').trim().toLowerCase();
  if (emailLower === 'demo@meditrack.app' && password === 'Demo@123') {
    return ensureDemoUser();
  }
  const db = readDb();
  const user = db.users.find((u) => u.email === emailLower);
  if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
    throw new Error('Invalid email or password.');
  }
  return sanitizeUser(user);
}

export function createSession(user) {
  const db = readDb();
  const now = Date.now();
  // Prune expired sessions
  db.sessions = db.sessions.filter((s) => new Date(s.expiresAt).getTime() > now);
  const token = crypto.randomBytes(32).toString('hex');
  const session = {
    token,
    userId: user.userId,
    email: user.email,
    fullName: user.fullName,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
  };
  db.sessions.push(session);
  writeDb(db);
  return session;
}

export function getSessionUser(token) {
  if (!token) return null;
  const db = readDb();
  const now = Date.now();
  const session = db.sessions.find(
    (s) => s.token === token && new Date(s.expiresAt).getTime() > now
  );
  if (!session) return null;
  return {
    userId: session.userId,
    uid: session.userId,
    email: session.email,
    fullName: session.fullName,
    displayName: session.fullName,
  };
}

export function deleteSession(token) {
  if (!token) return;
  const db = readDb();
  db.sessions = db.sessions.filter((s) => s.token !== token);
  writeDb(db);
}

export function listPatientCaregivers(patientUserId) {
  const db = readDb();
  return db.caregiverInvitations
    .filter((inv) => inv.patientUserId === patientUserId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(sanitizeInvitation);
}

export function createCaregiverInvitation({
  patientUserId,
  patientName,
  patientEmail,
  caregiverName = '',
  caregiverEmail,
  permissions = { viewAdherence: true, missedDoseAlerts: true },
}) {
  const emailLower = String(caregiverEmail || '').trim().toLowerCase();
  const patientEmailLower = String(patientEmail || '').trim().toLowerCase();

  if (!isValidEmail(emailLower)) {
    throw new Error('Please enter a valid caregiver email address.');
  }
  if (emailLower === patientEmailLower) {
    throw new Error('You cannot invite your own email as a caregiver.');
  }

  const db = readDb();
  const existingIndex = db.caregiverInvitations.findIndex(
    (inv) => inv.patientUserId === patientUserId && inv.caregiverEmail === emailLower
  );

  if (existingIndex !== -1) {
    const existing = db.caregiverInvitations[existingIndex];
    if (existing.status === 'pending' || existing.status === 'accepted') {
      throw new Error('This caregiver email has already been invited.');
    }
    // Remove previously rejected invitation so a fresh invite can be created
    db.caregiverInvitations.splice(existingIndex, 1);
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const invitation = {
    id: `cg_${crypto.randomUUID()}`,
    patientUserId,
    patientName: String(patientName || 'Patient').trim() || 'Patient',
    patientEmail: patientEmailLower,
    caregiverName: String(caregiverName || '').trim(),
    caregiverEmail: emailLower,
    caregiverUserId: '',
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(now.getTime() + INVITE_TTL_MS).toISOString(),
    status: 'pending',
    permissions: {
      viewAdherence: permissions?.viewAdherence !== false,
      missedDoseAlerts: permissions?.missedDoseAlerts !== false,
    },
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    respondedAt: null,
  };

  db.caregiverInvitations.unshift(invitation);
  writeDb(db);

  return { invitation: sanitizeInvitation(invitation), rawToken };
}

export function resendCaregiverInvitation({ invitationId, patientUserId }) {
  const db = readDb();
  const inv = db.caregiverInvitations.find((item) => item.id === invitationId);
  if (!inv) {
    throw new Error('Caregiver invitation not found.');
  }
  if (inv.patientUserId !== patientUserId) {
    throw new Error('You are not authorized to manage this invitation.');
  }
  if (inv.status === 'accepted') {
    throw new Error('This caregiver has already accepted the invitation.');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  inv.tokenHash = hashToken(rawToken);
  inv.expiresAt = new Date(now.getTime() + INVITE_TTL_MS).toISOString();
  inv.status = 'pending';
  inv.respondedAt = null;
  inv.updatedAt = now.toISOString();

  writeDb(db);
  return { invitation: sanitizeInvitation(inv), rawToken };
}

export function updateCaregiverPermissions({ invitationId, patientUserId, permissions }) {
  const db = readDb();
  const inv = db.caregiverInvitations.find((item) => item.id === invitationId);
  if (!inv) {
    throw new Error('Caregiver record not found.');
  }
  if (inv.patientUserId !== patientUserId) {
    throw new Error('You are not authorized to update these permissions.');
  }

  inv.permissions = {
    viewAdherence: Boolean(permissions?.viewAdherence),
    missedDoseAlerts: Boolean(permissions?.missedDoseAlerts),
  };
  inv.updatedAt = new Date().toISOString();
  writeDb(db);
  return sanitizeInvitation(inv);
}

export function removeCaregiver({ invitationId, patientUserId }) {
  const db = readDb();
  const inv = db.caregiverInvitations.find((item) => item.id === invitationId);
  if (!inv) {
    throw new Error('Caregiver record not found.');
  }
  if (inv.patientUserId !== patientUserId) {
    throw new Error('You are not authorized to remove this caregiver.');
  }

  db.caregiverInvitations = db.caregiverInvitations.filter((item) => item.id !== invitationId);
  db.caregiverNotifications = db.caregiverNotifications.filter(
    (n) => !(n.patientUserId === patientUserId && n.caregiverEmail === inv.caregiverEmail)
  );
  writeDb(db);
}

export function validateInvitationToken(rawToken) {
  const tokenHash = hashToken(rawToken);
  const db = readDb();
  const inv = db.caregiverInvitations.find((item) => item.tokenHash === tokenHash);
  if (!inv) {
    const err = new Error('Invalid invitation link. The invitation may have been revoked.');
    err.statusCode = 404;
    throw err;
  }
  if (inv.expiresAt && new Date(inv.expiresAt).getTime() < Date.now()) {
    const err = new Error('This invitation link has expired. Ask the patient to resend it.');
    err.statusCode = 410;
    throw err;
  }
  return sanitizeInvitation(inv);
}

export function respondToInvitation({ rawToken, action, user }) {
  if (!['accept', 'reject'].includes(action)) {
    throw new Error('Action must be accept or reject.');
  }
  const tokenHash = hashToken(rawToken);
  const db = readDb();
  const inv = db.caregiverInvitations.find((item) => item.tokenHash === tokenHash);

  if (!inv) {
    const err = new Error('Invalid invitation link. It may have been removed or superseded.');
    err.statusCode = 404;
    throw err;
  }
  if (inv.expiresAt && new Date(inv.expiresAt).getTime() < Date.now()) {
    const err = new Error('This invitation link has expired. Ask the patient to resend it.');
    err.statusCode = 410;
    throw err;
  }
  if (inv.status !== 'pending') {
    const err = new Error(`This invitation has already been ${inv.status}.`);
    err.statusCode = 409;
    throw err;
  }
  if (inv.caregiverEmail !== user.email.toLowerCase()) {
    const err = new Error(
      `This invitation was sent to ${inv.caregiverEmail}. Please sign in with that email address.`
    );
    err.statusCode = 403;
    throw err;
  }

  const now = new Date().toISOString();
  inv.status = action === 'accept' ? 'accepted' : 'rejected';
  inv.caregiverUserId = user.userId;
  if (!inv.caregiverName && user.fullName) {
    inv.caregiverName = user.fullName;
  }
  inv.respondedAt = now;
  inv.updatedAt = now;
  writeDb(db);
  return sanitizeInvitation(inv);
}

export function upsertPatientSnapshot({
  patientUserId,
  patientName,
  patientEmail,
  timezone,
  medicines = [],
  reminders = [],
  doseRecords = [],
}) {
  const db = readDb();
  db.patientSnapshots[patientUserId] = {
    patientUserId,
    patientName: patientName || 'Patient',
    patientEmail: (patientEmail || '').toLowerCase(),
    timezone: timezone || 'UTC',
    medicines: Array.isArray(medicines) ? medicines : [],
    reminders: Array.isArray(reminders) ? reminders : [],
    doseRecords: Array.isArray(doseRecords) ? doseRecords : [],
    updatedAt: new Date().toISOString(),
  };
  writeDb(db);
}

export function recordMissedDoseAlert({
  patientUserId,
  patientName,
  medicineId,
  medicineName,
  dosage,
  doseDate,
  scheduledTime,
  missedAt,
}) {
  const db = readDb();
  const eligibleCaregivers = db.caregiverInvitations.filter(
    (inv) =>
      inv.patientUserId === patientUserId &&
      inv.status === 'accepted' &&
      inv.permissions?.missedDoseAlerts === true
  );

  const createdAlerts = [];
  const timestamp = missedAt || new Date().toISOString();

  for (const cg of eligibleCaregivers) {
    const dedupeKey = `${patientUserId}_${cg.caregiverEmail}_${medicineId}_${doseDate}_${scheduledTime}`;
    const alreadyExists = db.caregiverNotifications.some((n) => n.dedupeKey === dedupeKey);
    if (alreadyExists) continue;

    const alert = {
      id: `cgalert_${crypto.randomUUID()}`,
      patientUserId,
      patientName: patientName || cg.patientName || 'Patient',
      caregiverUserId: cg.caregiverUserId || '',
      caregiverEmail: cg.caregiverEmail,
      medicineId,
      medicineName: medicineName || 'Medicine',
      dosage: dosage || '',
      doseDate,
      scheduledTime,
      missedAt: timestamp,
      dedupeKey,
      isRead: false,
      createdAt: timestamp,
    };
    db.caregiverNotifications.unshift(alert);
    createdAlerts.push(alert);
  }

  if (createdAlerts.length > 0) {
    writeDb(db);
  }
  return createdAlerts;
}

export function getCaregiverDashboard(user) {
  const db = readDb();
  const emailLower = user.email.toLowerCase();
  const now = Date.now();

  const myInvitations = db.caregiverInvitations.filter(
    (inv) => inv.caregiverEmail === emailLower || inv.caregiverUserId === user.userId
  );

  const pendingInvites = myInvitations
    .filter(
      (inv) =>
        inv.status === 'pending' &&
        (!inv.expiresAt || new Date(inv.expiresAt).getTime() > now)
    )
    .map(sanitizeInvitation);

  const acceptedLinks = myInvitations.filter((inv) => inv.status === 'accepted');

  const connectedPatients = acceptedLinks.map((inv) => {
    const safeInv = sanitizeInvitation(inv);
    const snapshot = db.patientSnapshots[inv.patientUserId] || null;
    const canViewAdherence = safeInv.permissions.viewAdherence;
    const canViewMissedAlerts = safeInv.permissions.missedDoseAlerts;

    const patientAlerts = canViewMissedAlerts
      ? db.caregiverNotifications.filter(
          (n) => n.patientUserId === inv.patientUserId && n.caregiverEmail === emailLower
        )
      : [];

    return {
      invitation: safeInv,
      patient: {
        uid: inv.patientUserId,
        fullName: snapshot?.patientName || inv.patientName,
        email: snapshot?.patientEmail || inv.patientEmail,
        timezone: snapshot?.timezone || 'UTC',
        lastSyncedAt: snapshot?.updatedAt || null,
      },
      // Backend-enforced permissions: never return medical records unless authorized
      medicines: canViewAdherence ? snapshot?.medicines || [] : [],
      reminders: canViewAdherence ? snapshot?.reminders || [] : [],
      doseRecords: canViewAdherence ? snapshot?.doseRecords || [] : [],
      missedAlerts: patientAlerts,
    };
  });

  const allowedPatientIds = new Set(
    acceptedLinks
      .filter((inv) => inv.permissions?.missedDoseAlerts === true)
      .map((inv) => inv.patientUserId)
  );

  const notifications = db.caregiverNotifications
    .filter(
      (n) => n.caregiverEmail === emailLower && allowedPatientIds.has(n.patientUserId)
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    pendingInvites,
    connectedPatients,
    notifications,
  };
}

export function respondToPendingInviteById({ invitationId, action, user }) {
  if (!['accept', 'reject'].includes(action)) {
    throw new Error('Action must be accept or reject.');
  }
  const db = readDb();
  const inv = db.caregiverInvitations.find((item) => item.id === invitationId);
  if (!inv) {
    const err = new Error('Invitation not found.');
    err.statusCode = 404;
    throw err;
  }
  if (inv.caregiverEmail !== user.email.toLowerCase()) {
    const err = new Error('You are not authorized to respond to this invitation.');
    err.statusCode = 403;
    throw err;
  }
  if (inv.expiresAt && new Date(inv.expiresAt).getTime() < Date.now()) {
    const err = new Error('This invitation has expired.');
    err.statusCode = 410;
    throw err;
  }
  if (inv.status !== 'pending') {
    const err = new Error(`Invitation already ${inv.status}.`);
    err.statusCode = 409;
    throw err;
  }

  const now = new Date().toISOString();
  inv.status = action === 'accept' ? 'accepted' : 'rejected';
  inv.caregiverUserId = user.userId;
  if (!inv.caregiverName && user.fullName) {
    inv.caregiverName = user.fullName;
  }
  inv.respondedAt = now;
  inv.updatedAt = now;
  writeDb(db);
  return sanitizeInvitation(inv);
}

export function markCaregiverNotificationRead({ notificationId, caregiverEmail }) {
  const db = readDb();
  const item = db.caregiverNotifications.find(
    (n) => n.id === notificationId && n.caregiverEmail === caregiverEmail.toLowerCase()
  );
  if (!item) {
    const err = new Error('Notification not found.');
    err.statusCode = 404;
    throw err;
  }
  item.isRead = true;
  writeDb(db);
  return item;
}

// --- PERSONAL AI ASSISTANT CHAT HISTORY & USER SNAPSHOT ---

export function getUserSnapshot(userId) {
  const db = readDb();
  return db.patientSnapshots[userId] || null;
}

export function listUserConversations(userId) {
  const db = readDb();
  return db.chatConversations
    .filter((c) => c.user_id === userId)
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .map((c) => ({
      conversation_id: c.conversation_id,
      user_id: c.user_id,
      title: c.title,
      created_at: c.created_at,
      updated_at: c.updated_at,
    }));
}

export function getUserConversationWithMessages({ userId, conversationId }) {
  const db = readDb();
  const conv = db.chatConversations.find((c) => c.conversation_id === conversationId);
  if (!conv) {
    const err = new Error('Conversation not found.');
    err.statusCode = 404;
    throw err;
  }
  if (conv.user_id !== userId) {
    const err = new Error('You are not authorized to access this conversation.');
    err.statusCode = 403;
    throw err;
  }
  const messages = db.chatMessages
    .filter((m) => m.conversation_id === conversationId && m.user_id === userId)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  return {
    conversation: {
      conversation_id: conv.conversation_id,
      user_id: conv.user_id,
      title: conv.title,
      context_state: conv.context_state || null,
      created_at: conv.created_at,
      updated_at: conv.updated_at,
    },
    messages,
  };
}

export function createOrAppendChatTurn({
  userId,
  conversationId,
  title,
  contextState,
  userContent,
  assistantContent,
  metadata = {},
}) {
  const db = readDb();
  const now = new Date();
  const userMsgTime = now.toISOString();
  const assistantMsgTime = new Date(now.getTime() + 1).toISOString();

  let conv;
  if (conversationId) {
    conv = db.chatConversations.find((c) => c.conversation_id === conversationId);
    if (!conv) {
      const err = new Error('Conversation not found.');
      err.statusCode = 404;
      throw err;
    }
    if (conv.user_id !== userId) {
      const err = new Error('You are not authorized to modify this conversation.');
      err.statusCode = 403;
      throw err;
    }
    conv.updated_at = assistantMsgTime;
    if (contextState !== undefined) {
      conv.context_state = contextState;
    }
  } else {
    conv = {
      conversation_id: `conv_${crypto.randomUUID()}`,
      user_id: userId,
      title: String(title || userContent).slice(0, 60).trim() || 'Medication Chat',
      context_state: contextState || null,
      created_at: userMsgTime,
      updated_at: assistantMsgTime,
    };
    db.chatConversations.unshift(conv);
  }

  const userMessage = {
    message_id: `msg_${crypto.randomUUID()}`,
    conversation_id: conv.conversation_id,
    user_id: userId,
    sender: 'user',
    message_content: userContent,
    created_at: userMsgTime,
  };

  const assistantMessage = {
    message_id: `msg_${crypto.randomUUID()}`,
    conversation_id: conv.conversation_id,
    user_id: userId,
    sender: 'assistant',
    message_content: assistantContent,
    metadata,
    created_at: assistantMsgTime,
  };

  db.chatMessages.push(userMessage, assistantMessage);
  writeDb(db);

  return {
    conversation: {
      conversation_id: conv.conversation_id,
      user_id: conv.user_id,
      title: conv.title,
      created_at: conv.created_at,
      updated_at: conv.updated_at,
    },
    userMessage,
    assistantMessage,
  };
}

export function deleteUserConversation({ userId, conversationId }) {
  const db = readDb();
  const conv = db.chatConversations.find((c) => c.conversation_id === conversationId);
  if (!conv) {
    const err = new Error('Conversation not found.');
    err.statusCode = 404;
    throw err;
  }
  if (conv.user_id !== userId) {
    const err = new Error('You are not authorized to delete this conversation.');
    err.statusCode = 403;
    throw err;
  }
  db.chatConversations = db.chatConversations.filter((c) => c.conversation_id !== conversationId);
  db.chatMessages = db.chatMessages.filter((m) => m.conversation_id !== conversationId);
  writeDb(db);
}

export function clearUserChatHistory(userId) {
  const db = readDb();
  db.chatConversations = db.chatConversations.filter((c) => c.user_id !== userId);
  db.chatMessages = db.chatMessages.filter((m) => m.user_id !== userId);
  writeDb(db);
}
