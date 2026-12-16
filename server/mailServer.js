import { createServer } from 'node:http';
import nodemailer from 'nodemailer';
import {
  authenticateLocalUser,
  clearUserChatHistory,
  createCaregiverInvitation,
  createOrAppendChatTurn,
  createSession,
  deleteSession,
  deleteUserConversation,
  ensureDemoUser,
  getCaregiverDashboard,
  getSessionUser,
  getUserConversationWithMessages,
  getUserSnapshot,
  listPatientCaregivers,
  listUserConversations,
  markCaregiverNotificationRead,
  recordMissedDoseAlert,
  registerLocalUser,
  removeCaregiver,
  resendCaregiverInvitation,
  respondToInvitation,
  respondToPendingInviteById,
  updateCaregiverPermissions,
  upsertPatientSnapshot,
  validateInvitationToken,
} from './caregiverStore.js';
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

function isSmtpConfigured() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  return Boolean(SMTP_HOST && SMTP_PORT && SMTP_USER && SMTP_PASS);
}

function createSmtpTransporter() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

async function trySendInviteEmail({ invitation, rawToken }) {
  const inviteLink = `${appBaseUrl}/caregiver-invite/${rawToken}`;

  if (!isSmtpConfigured()) {
    return {
      emailSent: false,
      inviteLink,
      emailMessage:
        'Invitation saved as Pending. Gmail SMTP is not configured in .env (set SMTP_USER and SMTP_PASS to send emails automatically). You can share the invitation link directly.',
    };
  }

  const { SMTP_USER, SMTP_FROM } = process.env;
  const requestedPermissions = [
    invitation.permissions?.viewAdherence && 'Adherence & medicine status',
    invitation.permissions?.missedDoseAlerts && 'Missed-dose alerts',
  ].filter(Boolean);

  const transporter = createSmtpTransporter();
  try {
    await transporter.sendMail({
      from: SMTP_FROM || SMTP_USER,
      to: invitation.caregiverEmail,
      replyTo: invitation.patientEmail || undefined,
      subject: `${invitation.patientName} invited you as a Caregiver on MediTrack`,
      text: [
        `Hello${invitation.caregiverName ? ` ${invitation.caregiverName}` : ''},`,
        '',
        `${invitation.patientName} (${invitation.patientEmail}) invited you to be a caregiver on MediTrack.`,
        `Granted permissions: ${requestedPermissions.join(', ') || 'None selected'}.`,
        '',
        'Open the secure invitation link below to review and accept or reject the invitation:',
        inviteLink,
        '',
        `This link expires on ${new Date(invitation.expiresAt).toLocaleString()}.`,
      ].join('\n'),
    });
    return {
      emailSent: true,
      inviteLink,
      emailMessage: `Invitation email sent to ${invitation.caregiverEmail}.`,
    };
  } catch (error) {
    console.error(`Gmail SMTP send failed (${error.code || 'SMTP error'}).`);
    return {
      emailSent: false,
      inviteLink,
      emailMessage:
        'Invitation saved as Pending, but Gmail SMTP could not send the email. Check SMTP_USER and SMTP_PASS in .env or share the invitation link manually.',
    };
  } finally {
    transporter.close();
  }
}

async function trySendMissedDoseEmails({ alerts, patientName }) {
  if (!isSmtpConfigured() || alerts.length === 0) return;
  const { SMTP_USER, SMTP_FROM } = process.env;
  const transporter = createSmtpTransporter();
  try {
    for (const alert of alerts) {
      await transporter.sendMail({
        from: SMTP_FROM || SMTP_USER,
        to: alert.caregiverEmail,
        subject: `MediTrack Missed-Dose Alert: ${patientName} (${alert.medicineName})`,
        text: [
          `Hello,`,
          '',
          `${patientName} missed a scheduled medication dose:`,
          `- Medicine: ${alert.medicineName}${alert.dosage ? ` (${alert.dosage})` : ''}`,
          `- Scheduled Time: ${alert.doseDate} at ${alert.scheduledTime}`,
          `- Alert Time: ${new Date(alert.missedAt).toLocaleString()}`,
          '',
          `Sign in to MediTrack (${appBaseUrl}/caregivers) to review details.`,
        ].join('\n'),
      });
    }
  } catch (error) {
    console.error(`Missed-dose email alert failed (${error.code || 'SMTP error'}).`);
  } finally {
    transporter.close();
  }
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

    // --- INVITATION TOKEN VALIDATION (PUBLIC READ-ONLY PREVIEW) ---
    if (pathname === '/api/caregivers/invite/validate' && method === 'GET') {
      const rawToken = url.searchParams.get('token') || '';
      if (!rawToken) {
        respond(response, 400, { error: 'Invitation token is required.' });
        return;
      }
      const invitation = validateInvitationToken(rawToken);
      respond(response, 200, { invitation });
      return;
    }

    if (pathname === '/api/caregivers/invite/respond' && method === 'POST') {
      const { user } = requireAuth(request);
      const body = await readJsonBody(request);
      const invitation = respondToInvitation({
        rawToken: body.token,
        action: body.action,
        user,
      });
      respond(response, 200, { invitation });
      return;
    }

    // --- PATIENT CAREGIVER MANAGEMENT ---
    if (pathname === '/api/caregivers' && method === 'GET') {
      const { user } = requireAuth(request);
      const caregivers = listPatientCaregivers(user.userId);
      respond(response, 200, { caregivers, smtpConfigured: isSmtpConfigured() });
      return;
    }

    if (pathname === '/api/caregivers/invite' && method === 'POST') {
      const { user } = requireAuth(request);
      const body = await readJsonBody(request);
      const { invitation, rawToken } = createCaregiverInvitation({
        patientUserId: user.userId,
        patientName: body.patientName || user.fullName,
        patientEmail: user.email,
        caregiverName: body.caregiverName,
        caregiverEmail: body.caregiverEmail,
        permissions: body.permissions,
      });

      const emailResult = await trySendInviteEmail({ invitation, rawToken });
      respond(response, 201, {
        invitation,
        ...emailResult,
      });
      return;
    }

    const resendMatch = pathname.match(/^\/api\/caregivers\/([^/]+)\/resend$/);
    if (resendMatch && method === 'POST') {
      const { user } = requireAuth(request);
      const invitationId = decodeURIComponent(resendMatch[1]);
      const { invitation, rawToken } = resendCaregiverInvitation({
        invitationId,
        patientUserId: user.userId,
      });
      const emailResult = await trySendInviteEmail({ invitation, rawToken });
      respond(response, 200, {
        invitation,
        ...emailResult,
      });
      return;
    }

    const permMatch = pathname.match(/^\/api\/caregivers\/([^/]+)\/permissions$/);
    if (permMatch && method === 'PATCH') {
      const { user } = requireAuth(request);
      const invitationId = decodeURIComponent(permMatch[1]);
      const body = await readJsonBody(request);
      const invitation = updateCaregiverPermissions({
        invitationId,
        patientUserId: user.userId,
        permissions: body.permissions,
      });
      respond(response, 200, { invitation });
      return;
    }

    const caregiverIdMatch = pathname.match(/^\/api\/caregivers\/([^/]+)$/);
    if (caregiverIdMatch && method === 'DELETE') {
      const { user } = requireAuth(request);
      const invitationId = decodeURIComponent(caregiverIdMatch[1]);
      removeCaregiver({
        invitationId,
        patientUserId: user.userId,
      });
      respond(response, 200, { removed: true });
      return;
    }

    // --- PATIENT SNAPSHOT SYNC & MISSED DOSE TRIGGER ---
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

    if (pathname === '/api/patient/missed-dose' && method === 'POST') {
      const { user } = requireAuth(request);
      const body = await readJsonBody(request);
      if (!body.medicineId || !body.doseDate || !body.scheduledTime) {
        respond(response, 400, {
          error: 'medicineId, doseDate, and scheduledTime are required.',
        });
        return;
      }
      const alerts = recordMissedDoseAlert({
        patientUserId: user.userId,
        patientName: body.patientName || user.fullName,
        medicineId: body.medicineId,
        medicineName: body.medicineName,
        dosage: body.dosage,
        doseDate: body.doseDate,
        scheduledTime: body.scheduledTime,
        missedAt: body.missedAt,
      });
      // Fire-and-forget email alerts for newly created missed-dose alerts
      trySendMissedDoseEmails({
        alerts,
        patientName: body.patientName || user.fullName,
      });
      respond(response, 200, { createdCount: alerts.length, alerts });
      return;
    }

    // --- CAREGIVER DASHBOARD & NOTIFICATIONS ---
    if (pathname === '/api/caregiver/dashboard' && method === 'GET') {
      const { user } = requireAuth(request);
      const dashboard = getCaregiverDashboard(user);
      respond(response, 200, dashboard);
      return;
    }

    const respondByIdMatch = pathname.match(/^\/api\/caregiver\/invitations\/([^/]+)\/respond$/);
    if (respondByIdMatch && method === 'POST') {
      const { user } = requireAuth(request);
      const invitationId = decodeURIComponent(respondByIdMatch[1]);
      const body = await readJsonBody(request);
      const invitation = respondToPendingInviteById({
        invitationId,
        action: body.action,
        user,
      });
      respond(response, 200, { invitation });
      return;
    }

    const notifReadMatch = pathname.match(/^\/api\/caregiver\/notifications\/([^/]+)\/read$/);
    if (notifReadMatch && method === 'POST') {
      const { user } = requireAuth(request);
      const notificationId = decodeURIComponent(notifReadMatch[1]);
      const notification = markCaregiverNotificationRead({
        notificationId,
        caregiverEmail: user.email,
      });
      respond(response, 200, { notification });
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
