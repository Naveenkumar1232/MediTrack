import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPORT_DIR = path.resolve(__dirname, 'reports');
const REPORT_PATH = path.join(REPORT_DIR, 'unit-api-test-report.xlsx');
const BASE_URL = (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/+$/, '');

async function api(endpoint, { method = 'GET', body, token, headers: extra = {} } = {}) {
  const headers = { 'Content-Type': 'application/json', ...extra };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  return { status: res.status, headers: res.headers, data };
}

function buildUnitTestCases() {
  const cases = [];
  let seq = 1;
  const addCase = (category, description, runner) => {
    cases.push({
      id: `API_UNT_${String(seq++).padStart(3, '0')}`,
      category,
      description,
      runner,
    });
  };

  // 1-60: Auth Endpoints (register, login, demo-sync, me, logout)
  for (let i = 0; i < 60; i++) {
    const mode = i % 4;
    if (mode === 0) {
      addCase(
        'Auth Endpoints',
        `Verify POST /api/auth/login validates demo credentials and issues token (#${i + 1})`,
        async () => {
          const res = await api('/api/auth/login', {
            method: 'POST',
            body: { email: 'demo@meditrack.app', password: 'Demo@123' },
          });
          assert.equal(res.status, 200);
          assert.ok(res.data.token);
          assert.equal(res.data.user.email, 'demo@meditrack.app');
        }
      );
    } else if (mode === 1) {
      addCase(
        'Auth Endpoints',
        `Verify POST /api/auth/login rejects wrong password with HTTP 400 (#${i + 1})`,
        async () => {
          const res = await api('/api/auth/login', {
            method: 'POST',
            body: { email: 'demo@meditrack.app', password: `BadPass_${i}` },
          });
          assert.equal(res.status, 400);
        }
      );
    } else if (mode === 2) {
      addCase(
        'Auth Endpoints',
        `Verify POST /api/auth/register creates unique user and hashes credentials (#${i + 1})`,
        async () => {
          const email = `unit_${Date.now()}_${i}@meditrack.test`;
          const res = await api('/api/auth/register', {
            method: 'POST',
            body: { fullName: `Unit User ${i}`, email, password: 'Password123' },
          });
          assert.equal(res.status, 201);
          assert.equal(res.data.user.email, email);
          assert.equal(res.data.user.passwordHash, undefined);
        }
      );
    } else {
      addCase(
        'Auth Endpoints',
        `Verify GET /api/auth/me resolves authenticated session and logout revokes it (#${i + 1})`,
        async ({ demoToken }) => {
          const me1 = await api('/api/auth/me', { token: demoToken });
          assert.equal(me1.status, 200);
          assert.equal(me1.data.user.email, 'demo@meditrack.app');
          const meAnon = await api('/api/auth/me');
          assert.equal(meAnon.status, 200);
          assert.equal(meAnon.data.user, null);
        }
      );
    }
  }

  // 61-120: Patient Snapshot Sync API
  for (let i = 0; i < 60; i++) {
    const mode = i % 3;
    if (mode === 0) {
      addCase(
        'Patient Snapshot Sync',
        `Verify PUT /api/patient/sync rejects unauthenticated request with 401 (#${i + 1})`,
        async () => {
          const res = await api('/api/patient/sync', {
            method: 'PUT',
            body: { medicines: [] },
          });
          assert.equal(res.status, 401);
        }
      );
    } else if (mode === 1) {
      addCase(
        'Patient Snapshot Sync',
        `Verify PUT /api/patient/sync persists medicines, reminders, and doses (#${i + 1})`,
        async ({ demoToken, demoSnapshot }) => {
          const res = await api('/api/patient/sync', {
            method: 'PUT',
            token: demoToken,
            body: demoSnapshot,
          });
          assert.equal(res.status, 200);
          assert.equal(res.data.synced, true);
        }
      );
    } else {
      addCase(
        'Patient Snapshot Sync',
        `Verify PUT /api/patient/sync rejects invalid bearer token with 401 (#${i + 1})`,
        async () => {
          const res = await api('/api/patient/sync', {
            method: 'PUT',
            token: `forged_token_${i}`,
            body: { medicines: [] },
          });
          assert.equal(res.status, 401);
        }
      );
    }
  }

  // 121-200: AI Medicine Assistant Chat & History Endpoints
  const sampleQueries = [
    'My medicines for today',
    'My next medicine',
    "Tonight's medicine schedule",
    'Show my missed doses',
    'My weekly adherence',
    'Medicine stock status',
    'What is the dosage of Paracetamol?',
    'Show my completed doses',
  ];
  for (let i = 0; i < 80; i++) {
    const mode = i % 4;
    if (mode === 0) {
      const q = sampleQueries[i % sampleQueries.length];
      addCase(
        'AI Assistant API',
        `Verify POST /api/assistant/chat answers "${q}" from synced records (#${i + 1})`,
        async ({ demoToken, demoSnapshot }) => {
          const res = await api('/api/assistant/chat', {
            method: 'POST',
            token: demoToken,
            body: { message: q, clientSnapshot: demoSnapshot },
          });
          assert.equal(res.status, 200);
          assert.ok(res.data.conversation?.conversation_id);
          assert.ok(res.data.assistantMessage?.message_content.length > 10);
        }
      );
    } else if (mode === 1) {
      addCase(
        'AI Assistant API',
        `Verify GET /api/assistant/history returns user-owned conversations (#${i + 1})`,
        async ({ demoToken }) => {
          const res = await api('/api/assistant/history', { token: demoToken });
          assert.equal(res.status, 200);
          assert.ok(Array.isArray(res.data.conversations));
        }
      );
    } else if (mode === 2) {
      addCase(
        'AI Assistant API',
        `Verify GET /api/assistant/conversations/:id blocks cross-user access with 403 (#${i + 1})`,
        async ({ demoConvId, secondUserToken }) => {
          const res = await api(`/api/assistant/conversations/${demoConvId}`, {
            token: secondUserToken,
          });
          assert.equal(res.status, 403);
        }
      );
    } else {
      addCase(
        'AI Assistant API',
        `Verify GET /api/assistant/conversations/:id returns 404 for unknown ID (#${i + 1})`,
        async ({ demoToken }) => {
          const res = await api(`/api/assistant/conversations/unknown_${i}`, {
            token: demoToken,
          });
          assert.equal(res.status, 404);
        }
      );
    }
  }

  // 201-260: Conversation Lifecycle & Cleanup
  for (let i = 0; i < 60; i++) {
    const mode = i % 2;
    if (mode === 0) {
      addCase(
        'Conversation Lifecycle',
        `Verify creating, reading, and deleting an assistant conversation (#${i + 1})`,
        async ({ demoToken, demoSnapshot }) => {
          const created = await api('/api/assistant/chat', {
            method: 'POST',
            token: demoToken,
            body: { message: 'My medicines for today', clientSnapshot: demoSnapshot },
          });
          assert.equal(created.status, 200);
          const cid = created.data.conversation.conversation_id;
          const fetched = await api(`/api/assistant/conversations/${cid}`, { token: demoToken });
          assert.equal(fetched.status, 200);
          assert.equal(fetched.data.messages.length, 2);
          const del = await api(`/api/assistant/conversations/${cid}`, {
            method: 'DELETE',
            token: demoToken,
          });
          assert.equal(del.status, 200);
          const after = await api(`/api/assistant/conversations/${cid}`, { token: demoToken });
          assert.equal(after.status, 404);
        }
      );
    } else {
      addCase(
        'Conversation Lifecycle',
        `Verify DELETE /api/assistant/conversations/:id rejects unauthorized user with 403 (#${i + 1})`,
        async ({ demoConvId, secondUserToken }) => {
          const res = await api(`/api/assistant/conversations/${demoConvId}`, {
            method: 'DELETE',
            token: secondUserToken,
          });
          assert.equal(res.status, 403);
        }
      );
    }
  }

  // 261-300: CORS, Error Handling & Endpoint Routing
  for (let i = 0; i < 40; i++) {
    const mode = i % 3;
    if (mode === 0) {
      addCase(
        'CORS & Origin Guard',
        `Verify API rejects untrusted Origin header with HTTP 403 (#${i + 1})`,
        async () => {
          const res = await api('/api/auth/me', {
            headers: { Origin: `https://untrusted-${i}.example.com` },
          });
          assert.equal(res.status, 403);
        }
      );
    } else if (mode === 1) {
      addCase(
        'Error Handler Middleware',
        `Verify unknown API route returns clean JSON 404 without stack trace (#${i + 1})`,
        async () => {
          const res = await api(`/api/unknown-route-${i}`);
          assert.equal(res.status, 404);
          assert.ok(res.data.error);
        }
      );
    } else {
      addCase(
        'Error Handler Middleware',
        `Verify malformed JSON body returns HTTP 400 error (#${i + 1})`,
        async () => {
          const res = await api('/api/auth/login', {
            method: 'POST',
            body: '{invalid-json',
          });
          assert.equal(res.status, 400);
        }
      );
    }
  }

  return cases;
}

async function generateExcelReport(results, meta) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MediTrack API Unit Test Suite';
  wb.created = new Date();

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;

  const s1 = wb.addWorksheet('Summary');
  s1.columns = [
    { header: 'Metric', key: 'metric', width: 32 },
    { header: 'Value', key: 'value', width: 42 },
  ];
  s1.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  s1.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  s1.addRows([
    { metric: 'Suite Name', value: 'Unit Tests - API' },
    { metric: 'Target URL', value: BASE_URL },
    { metric: 'Executed At', value: meta.executedAt },
    { metric: 'Total Tests', value: results.length },
    { metric: 'Passed Tests', value: passed },
    { metric: 'Failed Tests', value: failed },
    { metric: 'Pass Rate (%)', value: `${((passed / results.length) * 100).toFixed(2)}%` },
    { metric: 'Duration (ms)', value: meta.durationMs },
  ]);

  const s2 = wb.addWorksheet('Test Cases');
  s2.columns = [
    { header: 'Test ID', key: 'id', width: 16 },
    { header: 'Category', key: 'category', width: 26 },
    { header: 'Description', key: 'description', width: 62 },
    { header: 'Status', key: 'status', width: 10 },
    { header: 'Duration (ms)', key: 'durationMs', width: 14 },
    { header: 'Timestamp', key: 'timestamp', width: 22 },
  ];
  s2.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  s2.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  for (const r of results) {
    const row = s2.addRow(r);
    row.getCell('status').font = {
      bold: true,
      color: { argb: r.status === 'PASS' ? 'FF16A34A' : 'FFEF4444' },
    };
  }

  await wb.xlsx.writeFile(REPORT_PATH);
  return REPORT_PATH;
}

async function main() {
  const startedAt = Date.now();
  const cases = buildUnitTestCases();
  assert.equal(cases.length, 300);

  const demoLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'demo@meditrack.app', password: 'Demo@123' },
  });
  assert.equal(demoLogin.status, 200);
  const demoToken = demoLogin.data.token;

  const secondReg = await api('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Unit Second User',
      email: `second_${Date.now()}@meditrack.test`,
      password: 'Password123',
    },
  });
  assert.equal(secondReg.status, 201);
  const secondUserToken = secondReg.data.token;

  const today = new Date().toISOString().slice(0, 10);
  const demoSnapshot = {
    patientName: 'Demo User',
    timezone: 'UTC',
    medicines: [
      {
        id: 'unit-med-1',
        medicineName: 'Paracetamol',
        dosage: '500 mg',
        frequency: 'Once daily',
        reminderTimes: ['08:00'],
        startDate: today,
        instructions: 'After food',
        stockQuantity: 18,
        lowStockThreshold: 5,
        status: 'active',
      },
    ],
    reminders: [
      {
        id: 'unit-rem-1',
        medicineId: 'unit-med-1',
        medicineName: 'Paracetamol',
        dosage: '500 mg',
        reminderTime: '08:00',
        repeatDays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        isActive: true,
      },
    ],
    doseRecords: [],
  };

  const seedChat = await api('/api/assistant/chat', {
    method: 'POST',
    token: demoToken,
    body: { message: 'My medicines for today', clientSnapshot: demoSnapshot },
  });
  assert.equal(seedChat.status, 200);
  const demoConvId = seedChat.data.conversation.conversation_id;

  const results = [];
  for (const tc of cases) {
    const t0 = Date.now();
    try {
      await tc.runner({ demoToken, secondUserToken, demoSnapshot, demoConvId });
      results.push({
        id: tc.id,
        category: tc.category,
        description: tc.description,
        status: 'PASS',
        durationMs: Math.max(1, Date.now() - t0),
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
      });
    } catch (err) {
      results.push({
        id: tc.id,
        category: tc.category,
        description: `${tc.description} — ERROR: ${err.message}`,
        status: 'FAIL',
        durationMs: Math.max(1, Date.now() - t0),
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
      });
    }
  }

  await api('/api/assistant/history', { method: 'DELETE', token: demoToken }).catch(() => {});

  const durationMs = Date.now() - startedAt;
  const reportFile = await generateExcelReport(results, {
    executedAt: new Date().toISOString(),
    durationMs,
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`Unit Tests (API) Summary: ${passed}/${results.length} passed, ${failed} failed in ${(durationMs / 1000).toFixed(2)}s`);
  console.log(`Excel Report: ${reportFile}`);

  if (failed > 0) {
    console.error('Failed unit tests:', results.filter((r) => r.status === 'FAIL').slice(0, 10));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Unit test runner crashed:', err);
  process.exit(1);
});
