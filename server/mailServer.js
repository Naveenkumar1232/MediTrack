import { createServer } from 'node:http';
import nodemailer from 'nodemailer';

const port = Number(process.env.MAIL_API_PORT || 3001);
const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function respond(response, status, payload) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request) {
  const chunks = [];
  let totalSize = 0;
  for await (const chunk of request) {
    totalSize += chunk.length;
    if (totalSize > 16_384) throw new Error('Request body is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const server = createServer(async (request, response) => {
  if (request.url !== '/api/send-caregiver-invitation') {
    respond(response, 404, { error: 'Endpoint not found.' });
    return;
  }
  if (request.method !== 'POST') {
    respond(response, 405, { error: 'POST is required.' });
    return;
  }
  if (!allowedOrigins.has(request.headers.origin)) {
    respond(response, 403, { error: 'Request origin is not allowed.' });
    return;
  }

  let payload;
  try {
    payload = await readJsonBody(request);
  } catch (error) {
    respond(response, 400, { error: error.message || 'Invalid request body.' });
    return;
  }

  const caregiverEmail = String(payload.caregiverEmail || '').trim();
  const patientEmail = String(payload.patientEmail || '').trim();
  const patientName = String(payload.patientName || 'A MediTrack user').trim();
  const caregiverName = String(payload.caregiverName || '').trim();
  const permissions = payload.permissions || {};
  if (!emailPattern.test(caregiverEmail) || !emailPattern.test(patientEmail)) {
    respond(response, 400, { error: 'A valid patient and caregiver email are required.' });
    return;
  }
  if (caregiverEmail.toLowerCase() === patientEmail.toLowerCase()) {
    respond(response, 400, { error: 'You cannot email an invitation to yourself.' });
    return;
  }

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
    respond(response, 503, {
      error: 'Gmail SMTP is not configured. Set SMTP_USER and SMTP_PASS in .env, then restart npm run dev:mail.',
    });
    return;
  }

  const requestedPermissions = [
    permissions.viewAdherence && 'adherence and medicine status',
    permissions.missedDoseAlerts && 'missed-dose alerts',
  ].filter(Boolean);

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  try {
    await transporter.sendMail({
      from: SMTP_FROM || SMTP_USER,
      to: caregiverEmail,
      replyTo: patientEmail,
      subject: `${patientName} invited you to MediTrack`,
      text: [
        `Hello${caregiverName ? ` ${caregiverName}` : ''},`,
        '',
        `${patientName} invited you to support their medicine tracking on MediTrack.`,
        `Requested permissions: ${requestedPermissions.join(', ') || 'none selected'}.`,
        '',
        'This invitation was sent from a local MediTrack demo. It does not grant remote access to health records; the app currently stores demo data only in the patient’s browser.',
        '',
        `Reply to this email to contact ${patientName}.`,
      ].join('\n'),
    });
    respond(response, 200, { sent: true });
  } catch (error) {
    console.error(`Gmail SMTP send failed (${error.code || 'SMTP error'}).`);
    respond(response, 502, {
      error: 'Gmail could not send the invitation. Check the Gmail address and App Password in .env.',
    });
  } finally {
    transporter.close();
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`MediTrack local mail API listening on http://127.0.0.1:${port}`);
});

server.on('error', (error) => {
  console.error(`Could not start the local mail API: ${error.message}`);
  process.exitCode = 1;
});
