import { createServer } from 'node:http';
import {
  authenticateLocalUser,
  clearUserChatHistory,
  createOrAppendChatTurn,
  createSession,
  deleteSession,
  deleteUserConversation,
  ensureDemoUser,
  getSessionUser,
  getUserConversationWithMessages,
  getUserSnapshot,
  listUserConversations,
  registerLocalUser,
  upsertPatientSnapshot,
} from './dataStore.js';
import { generateAssistantReply } from './aiAssistantService.js';

const port = Number(process.env.MAIL_API_PORT || 3001);
const appBaseUrl = (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/+$/, '');
const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  appBaseUrl,
]);

function respond(response, status, payload, extraHeaders = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...extraHeaders,
  });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request, maxBytes = 512_000) {
  const chunks = [];
  let totalSize = 0;
  for await (const chunk of request) {
    totalSize += chunk.length;
    if (totalSize > maxBytes) {
      const err = new Error('Request body is too large.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function parseCookies(cookieHeader = '') {
  const result = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function extractSessionToken(request) {
  const authHeader = request.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookies = parseCookies(request.headers.cookie);
  return cookies.meditrack_session || '';
}

function sessionCookieHeader(token, maxAgeSeconds = 7 * 24 * 60 * 60) {
  return `meditrack_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function requireAuth(request) {
  const token = extractSessionToken(request);
  const user = getSessionUser(token);
  if (!user) {
    const err = new Error('Authentication required. Please sign in.');
    err.statusCode = 401;
    throw err;
  }
  return { user, token };
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url || '/', `http://127.0.0.1:${port}`);
  const pathname = url.pathname;
  const method = request.method || 'GET';

  if (
    request.headers.origin &&
    !allowedOrigins.has(request.headers.origin)
  ) {
    respond(response, 403, { error: 'Request origin is not allowed.' });
    return;
  }

  try {
    // --- AUTH ENDPOINTS ---
    if (pathname === '/api/auth/register' && method === 'POST') {
      const body = await readJsonBody(request);
      const user = registerLocalUser({
        fullName: body.fullName,
        email: body.email,
        password: body.password,
      });
      const session = createSession(user);
      respond(
        response,
        201,
        { user, token: session.token },
        { 'Set-Cookie': sessionCookieHeader(session.token) }
      );
      return;
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody(request);
      const user = authenticateLocalUser({
        email: body.email,
        password: body.password,
      });
      const session = createSession(user);
      respond(
        response,
        200,
        { user, token: session.token },
        { 'Set-Cookie': sessionCookieHeader(session.token) }
      );
      return;
    }

    if (pathname === '/api/auth/demo-sync' && method === 'POST') {
      const existing = getSessionUser(extractSessionToken(request));
      if (existing) {
        respond(response, 200, { user: existing });
        return;
      }
      const demoUser = ensureDemoUser();
      const session = createSession(demoUser);
      respond(
        response,
        200,
        { user: demoUser, token: session.token },
        { 'Set-Cookie': sessionCookieHeader(session.token) }
      );
      return;
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      const token = extractSessionToken(request);
      deleteSession(token);
      respond(
        response,
        200,
        { ok: true },
        { 'Set-Cookie': sessionCookieHeader('', 0) }
      );
      return;
    }

    if (pathname === '/api/auth/me' && method === 'GET') {
      const token = extractSessionToken(request);
      const user = getSessionUser(token);
      if (!user) {
        respond(response, 200, { user: null });
        return;
      }
      respond(response, 200, { user });
      return;
    }

    // --- PATIENT SNAPSHOT SYNC ---
    if (pathname === '/api/patient/sync' && method === 'PUT') {
      const { user } = requireAuth(request);
      const body = await readJsonBody(request, 2_000_000);
      upsertPatientSnapshot({
        patientUserId: user.userId,
        patientName: body.patientName || user.fullName,
        patientEmail: user.email,
        timezone: body.timezone,
        medicines: body.medicines,
        reminders: body.reminders,
        doseRecords: body.doseRecords,
      });
      respond(response, 200, { synced: true });
      return;
    }

    // --- PERSONAL AI MEDICINE ASSISTANT ENDPOINTS ---
    if (pathname === '/api/assistant/chat' && method === 'POST') {
      const { user } = requireAuth(request);
      const body = await readJsonBody(request, 2_000_000);
      const message = String(body.message || '').trim();
      if (!message) {
        respond(response, 400, { error: 'Please enter a message before sending.' });
        return;
      }

      let existingConv = null;
      let existingMessages = [];
      if (body.conversationId) {
        const found = getUserConversationWithMessages({
          userId: user.userId,
          conversationId: body.conversationId,
        });
        existingConv = found.conversation;
        existingMessages = found.messages;
      }

      if (body.clientSnapshot && typeof body.clientSnapshot === 'object') {
        upsertPatientSnapshot({
          patientUserId: user.userId,
          patientName: body.clientSnapshot.patientName || user.fullName,
          patientEmail: user.email,
          timezone: body.clientSnapshot.timezone,
          medicines: body.clientSnapshot.medicines,
          reminders: body.clientSnapshot.reminders,
          doseRecords: body.clientSnapshot.doseRecords,
        });
      }

      const snapshot = getUserSnapshot(user.userId);
      const aiResult = await generateAssistantReply({
        question: message,
        snapshot,
        contextState: existingConv?.context_state || null,
        recentMessages: existingMessages,
      });

      const saved = createOrAppendChatTurn({
        userId: user.userId,
        conversationId: body.conversationId || null,
        title: message,
        contextState: aiResult.contextState,
        userContent: message,
        assistantContent: aiResult.answer,
        metadata: {
          intent: aiResult.intent,
          engine: aiResult.engine,
        },
      });

      respond(response, 200, {
        ...saved,
        intent: aiResult.intent,
        engine: aiResult.engine,
      });
      return;
    }

    if (pathname === '/api/assistant/history' && method === 'GET') {
      const { user } = requireAuth(request);
      const conversations = listUserConversations(user.userId);
      respond(response, 200, { conversations });
      return;
    }

    if (pathname === '/api/assistant/history' && method === 'DELETE') {
      const { user } = requireAuth(request);
      clearUserChatHistory(user.userId);
      respond(response, 200, { cleared: true });
      return;
    }

    const assistantConvMatch = pathname.match(/^\/api\/assistant\/conversations\/([^/]+)$/);
    if (assistantConvMatch && method === 'GET') {
      const { user } = requireAuth(request);
      const conversationId = decodeURIComponent(assistantConvMatch[1]);
      const data = getUserConversationWithMessages({
        userId: user.userId,
        conversationId,
      });
      respond(response, 200, data);
      return;
    }

    if (assistantConvMatch && method === 'DELETE') {
      const { user } = requireAuth(request);
      const conversationId = decodeURIComponent(assistantConvMatch[1]);
      deleteUserConversation({
        userId: user.userId,
        conversationId,
      });
      respond(response, 200, { deleted: true });
      return;
    }

    respond(response, 404, { error: 'Endpoint not found.' });
  } catch (error) {
    const status = error.statusCode || 400;
    respond(response, status, { error: error.message || 'Request failed.' });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`MediTrack backend API listening on http://127.0.0.1:${port}`);
});

server.on('error', (error) => {
  console.error(`Could not start the MediTrack backend API: ${error.message}`);
  process.exitCode = 1;
});
