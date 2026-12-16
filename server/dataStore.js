import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'meditrack-db.json');

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const DEFAULT_DB = {
  users: [],
  sessions: [],
  patientSnapshots: {},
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
      patientSnapshots:
        parsed.patientSnapshots && typeof parsed.patientSnapshots === 'object'
          ? parsed.patientSnapshots
          : {},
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
  const payload = JSON.stringify(db, null, 2);
  const tmpPath = `${DB_PATH}.${process.hrtime.bigint()}.tmp`;
  fs.writeFileSync(tmpPath, payload, 'utf8');
  try {
    fs.renameSync(tmpPath, DB_PATH);
  } catch (err) {
    if (err?.code === 'EPERM' || err?.code === 'EBUSY') {
      fs.writeFileSync(DB_PATH, payload, 'utf8');
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore temp cleanup errors
      }
      return;
    }
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // ignore temp cleanup errors
    }
    throw err;
  }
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
