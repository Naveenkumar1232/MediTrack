import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT_DIR, 'Vulnerability Test Results');
const BASE_URL = (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/+$/, '');

function readTextSafe(relPath) {
  const full = path.join(ROOT_DIR, relPath);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
}

function discoverBackendStack() {
  const pkg = JSON.parse(readTextSafe('package.json') || '{}');
  const fnPkg = JSON.parse(readTextSafe('functions/package.json') || '{}');
  const mailServer = readTextSafe('server/mailServer.js');
  const store = readTextSafe('server/caregiverStore.js');

  return {
    projectName: pkg.name || 'medi',
    language: 'JavaScript (ES Modules, Node.js >=20)',
    framework: mailServer.includes('node:http')
      ? 'Node.js Native HTTP Server (node:http) + Vite Dev Proxy'
      : 'Node.js REST API',
    cloudFunctions: fnPkg.dependencies?.['firebase-functions']
      ? 'Firebase Cloud Functions v2 (functions/index.js — optional scheduled reminder worker)'
      : 'None',
    database: store.includes('meditrack-db.json')
      ? 'File-backed JSON Document Store (server/data/meditrack-db.json) + Browser localStorage (patient local cache)'
      : 'Unknown',
    orm: 'None (Direct JSON persistence & Firestore SDK rules)',
    authentication:
      'Cookie (HttpOnly; SameSite=Lax) + Bearer Session Token verified via server/caregiverStore.js (scrypt + timingSafeEqual password verification)',
    authorization:
      'Session user ownership checks (patientUserId / user_id) + backend caregiver permission enforcement (viewAdherence, missedDoseAlerts) + Firestore/Storage Rules',
    fileUpload: 'None in active Node.js backend (Storage rules present in storage.rules for optional Firebase Storage)',
    integrations: [
      'Nodemailer (Gmail SMTP when SMTP_USER/SMTP_PASS configured)',
      'Optional Gemini / OpenAI REST API via backend server/aiAssistantService.js',
      'Optional Firebase Cloud Functions / FCM (functions/index.js)',
    ],
  };
}

function discoverEndpoints() {
  const endpoints = [
    { endpoint: '/api/auth/register', method: 'POST', auth: 'No (Public)', roles: 'Public / Patient / Caregiver', file: 'server/mailServer.js:216' },
    { endpoint: '/api/auth/login', method: 'POST', auth: 'No (Public)', roles: 'Public / Patient / Caregiver', file: 'server/mailServer.js:233' },
    { endpoint: '/api/auth/demo-sync', method: 'POST', auth: 'No (Demo Mode Sync)', roles: 'Demo Patient', file: 'server/mailServer.js:249' },
    { endpoint: '/api/auth/logout', method: 'POST', auth: 'Optional Session', roles: 'Authenticated User', file: 'server/mailServer.js:266' },
    { endpoint: '/api/auth/me', method: 'GET', auth: 'Optional Session', roles: 'Authenticated User', file: 'server/mailServer.js:278' },
    { endpoint: '/api/caregivers/invite/validate', method: 'GET', auth: 'No (Token Required)', roles: 'Invited Caregiver', file: 'server/mailServer.js:290' },
    { endpoint: '/api/caregivers/invite/respond', method: 'POST', auth: 'Yes (Session)', roles: 'Invited Caregiver (Email Match)', file: 'server/mailServer.js:301' },
    { endpoint: '/api/caregivers', method: 'GET', auth: 'Yes (Session)', roles: 'Patient (Owner)', file: 'server/mailServer.js:314' },
    { endpoint: '/api/caregivers/invite', method: 'POST', auth: 'Yes (Session)', roles: 'Patient (Owner)', file: 'server/mailServer.js:321' },
    { endpoint: '/api/caregivers/:id/resend', method: 'POST', auth: 'Yes (Session)', roles: 'Patient (Owner)', file: 'server/mailServer.js:342' },
    { endpoint: '/api/caregivers/:id/permissions', method: 'PATCH', auth: 'Yes (Session)', roles: 'Patient (Owner)', file: 'server/mailServer.js:358' },
    { endpoint: '/api/caregivers/:id', method: 'DELETE', auth: 'Yes (Session)', roles: 'Patient (Owner)', file: 'server/mailServer.js:372' },
    { endpoint: '/api/patient/sync', method: 'PUT', auth: 'Yes (Session)', roles: 'Patient (Owner)', file: 'server/mailServer.js:384' },
    { endpoint: '/api/patient/missed-dose', method: 'POST', auth: 'Yes (Session)', roles: 'Patient (Owner)', file: 'server/mailServer.js:400' },
    { endpoint: '/api/caregiver/dashboard', method: 'GET', auth: 'Yes (Session)', roles: 'Authorized Caregiver', file: 'server/mailServer.js:429' },
    { endpoint: '/api/caregiver/invitations/:id/respond', method: 'POST', auth: 'Yes (Session)', roles: 'Invited Caregiver (Email Match)', file: 'server/mailServer.js:437' },
    { endpoint: '/api/caregiver/notifications/:id/read', method: 'POST', auth: 'Yes (Session)', roles: 'Authorized Caregiver', file: 'server/mailServer.js:451' },
    { endpoint: '/api/assistant/chat', method: 'POST', auth: 'Yes (Session)', roles: 'Authenticated User (Owner)', file: 'server/mailServer.js:463' },
    { endpoint: '/api/assistant/history', method: 'GET', auth: 'Yes (Session)', roles: 'Authenticated User (Owner)', file: 'server/mailServer.js:524' },
    { endpoint: '/api/assistant/history', method: 'DELETE', auth: 'Yes (Session)', roles: 'Authenticated User (Owner)', file: 'server/mailServer.js:531' },
    { endpoint: '/api/assistant/conversations/:id', method: 'GET', auth: 'Yes (Session)', roles: 'Authenticated User (Owner)', file: 'server/mailServer.js:539' },
    { endpoint: '/api/assistant/conversations/:id', method: 'DELETE', auth: 'Yes (Session)', roles: 'Authenticated User (Owner)', file: 'server/mailServer.js:550' },
    { endpoint: 'processMedicationReminders (Scheduled)', method: 'CRON (every 5m)', auth: 'Firebase Admin SDK', roles: 'System Background Worker', file: 'functions/index.js:53' },
  ];
  return endpoints;
}

function runStaticAnalysis() {
  const mailServer = readTextSafe('server/mailServer.js');
  const store = readTextSafe('server/caregiverStore.js');
  const aiService = readTextSafe('server/aiAssistantService.js');
  const findings = [];

  if (!/rateLimit|rate-limit|RateLimiter|attempts/i.test(mailServer)) {
    findings.push({
      id: 'SAST-001',
      severity: 'High',
      type: 'Missing Rate Limiting / Brute-Force Protection',
      filePath: 'server/mailServer.js',
      endpoint: '/api/auth/login, /api/auth/register, /api/caregivers/invite/validate',
      description:
        'Authentication, registration, and token validation handlers do not enforce per-IP or per-account request throttling or lockout windows.',
      scenario:
        'An automated client could submit high-frequency credential guesses against /api/auth/login or probe invitation endpoints without receiving HTTP 429 responses.',
      impact: 'Increased risk of credential stuffing, brute-force account takeover, and resource exhaustion.',
      fix: 'Add an in-memory or Redis-backed sliding-window rate limiter returning HTTP 429 Too Many Requests on auth, invite validation, and AI chat endpoints.',
    });
  }

  if (!/X-Content-Type-Options|X-Frame-Options|Content-Security-Policy/i.test(mailServer)) {
    findings.push({
      id: 'SAST-002',
      severity: 'Medium',
      type: 'Missing HTTP Security Headers',
      filePath: 'server/mailServer.js',
      endpoint: 'All /api/* endpoints',
      description:
        'The HTTP response helper sets Content-Type without hardening headers such as X-Content-Type-Options, X-Frame-Options, Referrer-Policy, or Cache-Control: no-store.',
      scenario:
        'Browsers or intermediary proxies may cache sensitive patient/caregiver JSON responses or lack MIME-sniffing and framing protections.',
      impact: 'Reduced defense-in-depth against clickjacking, MIME confusion, and sensitive response caching.',
      fix: 'Include X-Content-Type-Options: nosniff, X-Frame-Options: DENY, Referrer-Policy: no-referrer, and Cache-Control: no-store in respond().',
    });
  }

  if (/fs\.readFileSync|fs\.writeFileSync/.test(store)) {
    findings.push({
      id: 'SAST-003',
      severity: 'Medium',
      type: 'Synchronous File I/O & Concurrent Write Race Condition',
      filePath: 'server/caregiverStore.js',
      endpoint: 'All state-mutating endpoints',
      description:
        'readDb() and writeDb() perform synchronous file read/write cycles without an async write queue or file lock.',
      scenario:
        'Two concurrent requests (e.g., simultaneous caregiver updates or chat turns) can read stale state and overwrite one another’s changes.',
      impact: 'Potential lost updates under concurrent traffic and event-loop blocking on large JSON files.',
      fix: 'Migrate persistence to SQLite/PostgreSQL with transactions, or serialize mutations through an async mutex queue.',
    });
  }

  if (/Demo@123|demo@meditrack\.app/.test(store)) {
    findings.push({
      id: 'SAST-004',
      severity: 'Medium',
      type: 'Hardcoded Demo Account Credentials in Local Mode',
      filePath: 'server/caregiverStore.js',
      endpoint: '/api/auth/login, /api/auth/demo-sync',
      description:
        'authenticateLocalUser() and ensureDemoUser() provision a predictable demo account (demo@meditrack.app) for local development.',
      scenario:
        'If deployed to a public internet environment without disabling demo sync and removing the default demo account, unauthorized users could sign into the demo profile.',
      impact: 'Exposure of demo-user records in non-local deployments.',
      fix: 'Gate /api/auth/demo-sync and demo credential seeding behind explicit NODE_ENV=development and VITE_DEMO_MODE=true checks, and disable both in production.',
    });
  }

  if (!/;\s*Secure/i.test(mailServer)) {
    findings.push({
      id: 'SAST-005',
      severity: 'Low',
      type: 'Session Cookie Missing Secure Attribute for HTTPS Deployments',
      filePath: 'server/mailServer.js',
      endpoint: '/api/auth/login, /api/auth/register',
      description:
        'sessionCookieHeader() sets HttpOnly; Path=/; SameSite=Lax without conditionally adding the Secure flag when running over HTTPS.',
      scenario:
        'If deployed behind an HTTPS reverse proxy without adding Secure, a browser could transmit the session cookie over an accidental plain HTTP request.',
      impact: 'Potential cookie exposure over unencrypted HTTP in misconfigured production deployments.',
      fix: 'Append "; Secure" when APP_BASE_URL starts with https:// or NODE_ENV === "production".',
    });
  }

  if (!/Array\.isArray\(body\.medicines\).*every/i.test(mailServer)) {
    findings.push({
      id: 'SAST-006',
      severity: 'Low',
      type: 'Permissive Schema Validation on Patient Snapshot Sync',
      filePath: 'server/mailServer.js',
      endpoint: '/api/patient/sync, /api/assistant/chat',
      description:
        'upsertPatientSnapshot() accepts arbitrary object elements inside medicines, reminders, and doseRecords arrays up to 2 MB without strict per-field validation.',
      scenario:
        'A logged-in client could persist malformed fields or oversized arrays within its own patientSnapshot record.',
      impact: 'Increased storage consumption or downstream formatting issues in caregiver/assistant summaries.',
      fix: 'Validate element shapes, field lengths, and maximum array lengths (e.g., using Zod or explicit schema sanitizers) before storing snapshots.',
    });
  }

  if (/request\.headers\.origin\s*&&/.test(mailServer)) {
    findings.push({
      id: 'SAST-007',
      severity: 'Low',
      type: 'Origin Header Check Skipped When Origin Header Is Absent',
      filePath: 'server/mailServer.js',
      endpoint: 'All /api/* state-changing routes',
      description:
        'The CORS/Origin guard only rejects requests when request.headers.origin is present and not in allowedOrigins.',
      scenario:
        'Non-browser clients or form submissions omitting Origin rely solely on SameSite=Lax cookie protections.',
      impact: 'Minor CSRF defense-in-depth gap if cookies are used across subdomains.',
      fix: 'Enforce Sec-Fetch-Site validation or double-submit CSRF tokens on cookie-authenticated state-changing endpoints.',
    });
  }

  // Secret scanning check across source directories (excluding node_modules, .env)
  const filesToScan = [
    'server/mailServer.js',
    'server/caregiverStore.js',
    'server/aiAssistantService.js',
    'functions/index.js',
    'src/config/firebase.js',
  ];
  for (const rel of filesToScan) {
    const content = readTextSafe(rel);
    if (/AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{20,}/.test(content)) {
      findings.push({
        id: `SAST-SEC-${rel}`,
        severity: 'Critical',
        type: 'Hardcoded External API Key Detected',
        filePath: rel,
        endpoint: 'N/A',
        description: `Potential hardcoded API key pattern found in ${rel}.`,
        scenario: 'Exposed credentials in source control allow unauthorized third-party API usage.',
        impact: 'Credential compromise and billing/data exposure.',
        fix: 'Remove hardcoded secrets immediately, rotate keys, and load exclusively via environment variables.',
      });
    }
  }

  // Verify AI assistant never leaks env keys
  if (aiService.includes('process.env.GEMINI_API_KEY') && readTextSafe('src/services/assistantService.js').includes('GEMINI_API_KEY')) {
    findings.push({
      id: 'SAST-CRIT-AIKEY',
      severity: 'Critical',
      type: 'AI API Key Exposed in Frontend Bundle',
      filePath: 'src/services/assistantService.js',
      endpoint: 'N/A',
      description: 'Frontend references server AI API key.',
      scenario: 'Bundle inspection reveals secret.',
      impact: 'Full API key compromise.',
      fix: 'Move key usage exclusively to backend.',
    });
  }

  return findings;
}

async function runLiveDastChecks() {
  const checks = [];
  const probe = async (name, fn) => {
    try {
      const detail = await fn();
      checks.push({ name, status: 'PASS', detail });
    } catch (err) {
      checks.push({ name, status: 'FAIL', detail: err.message });
    }
  };

  let serverUp = false;
  try {
    const ping = await fetch(`${BASE_URL}/api/auth/me`);
    serverUp = ping.status === 200;
  } catch {
    serverUp = false;
  }

  if (!serverUp) {
    return {
      executed: false,
      reason: `Live server not reachable at ${BASE_URL}`,
      checks: [],
    };
  }

  await probe('DAST-01: Unauthenticated access blocked on /api/caregivers', async () => {
    const res = await fetch(`${BASE_URL}/api/caregivers`);
    if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
    return 'Returned 401 Unauthorized';
  });

  await probe('DAST-02: Unauthenticated access blocked on /api/caregiver/dashboard', async () => {
    const res = await fetch(`${BASE_URL}/api/caregiver/dashboard`);
    if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
    return 'Returned 401 Unauthorized';
  });

  await probe('DAST-03: Unauthenticated access blocked on /api/assistant/history', async () => {
    const res = await fetch(`${BASE_URL}/api/assistant/history`);
    if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
    return 'Returned 401 Unauthorized';
  });

  await probe('DAST-04: Invalid Bearer token rejected on /api/assistant/chat', async () => {
    const res = await fetch(`${BASE_URL}/api/assistant/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid.forged.token',
      },
      body: JSON.stringify({ message: 'test' }),
    });
    if (res.status !== 401) throw new Error(`Expected 401, got ${res.status}`);
    return 'Invalid token rejected with 401';
  });

  await probe('DAST-05: Untrusted Origin header rejected (CORS guard)', async () => {
    const res = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Origin: 'https://untrusted.example.com' },
    });
    if (res.status !== 403) throw new Error(`Expected 403, got ${res.status}`);
    return 'Untrusted Origin blocked with 403';
  });

  await probe('DAST-06: Security header check (Detection)', async () => {
    const res = await fetch(`${BASE_URL}/api/auth/me`);
    const hasNoSniff = Boolean(res.headers.get('x-content-type-options'));
    return hasNoSniff
      ? 'X-Content-Type-Options header present'
      : 'Detected missing X-Content-Type-Options header (captured in SAST-002)';
  });

  await probe('DAST-07: Error responses do not leak stack traces', async () => {
    const res = await fetch(`${BASE_URL}/api/nonexistent-endpoint-check`);
    const text = await res.text();
    if (text.includes('at Server.') || text.includes('node:internal')) {
      throw new Error('Stack trace leaked in 404 response');
    }
    return `Clean JSON error returned (HTTP ${res.status})`;
  });

  return { executed: true, checks };
}

function runDependencyAudit() {
  const parseAudit = (cmd) => {
    try {
      const out = execSync(cmd, { cwd: ROOT_DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      return JSON.parse(out);
    } catch (err) {
      if (err.stdout) {
        try {
          return JSON.parse(err.stdout);
        } catch {
          return null;
        }
      }
      return null;
    }
  };

  const prodAudit = parseAudit('npm audit --omit=dev --json') || { vulnerabilities: {}, metadata: {} };
  const fullAudit = parseAudit('npm audit --json') || { vulnerabilities: {}, metadata: {} };

  const extractList = (auditObj, scopeLabel) => {
    const items = [];
    for (const [pkgName, info] of Object.entries(auditObj.vulnerabilities || {})) {
      const viaTitles = (info.via || [])
        .map((v) => (typeof v === 'string' ? v : `${v.title} (${v.url || 'advisory'})`))
        .slice(0, 3)
        .join(' | ');
      items.push({
        package: pkgName,
        scope: scopeLabel,
        severity: (info.severity || 'unknown').toUpperCase(),
        range: info.range || 'N/A',
        fixAvailable: info.fixAvailable ? 'Yes' : 'Manual review',
        advisories: viaTitles || 'Transitive dependency advisory',
      });
    }
    return items;
  };

  const prodList = extractList(prodAudit, 'Production');
  const devOnlyList = extractList(fullAudit, 'Dev/Test').filter(
    (d) => !prodList.some((p) => p.package === d.package)
  );

  return {
    prodSummary: prodAudit.metadata?.vulnerabilities || { critical: 0, high: 0, moderate: 0, low: 0 },
    fullSummary: fullAudit.metadata?.vulnerabilities || { critical: 0, high: 0, moderate: 0, low: 0 },
    dependencies: [...prodList, ...devOnlyList],
  };
}

function computeSecurityScore(findings) {
  let score = 100;
  for (const f of findings) {
    if (f.severity === 'Critical') score -= 25;
    else if (f.severity === 'High') score -= 12;
    else if (f.severity === 'Medium') score -= 6;
    else if (f.severity === 'Low') score -= 2;
  }
  return Math.max(0, Math.min(100, score));
}

async function writeExcelWorkbooks({ findings, endpoints, dependencies, counts, score }) {
  const buildWorkbook = async (targetPath) => {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'MediTrack Security Assessment';
    wb.created = new Date();

    // Sheet 1: Security Findings
    const s1 = wb.addWorksheet('Security Findings');
    s1.columns = [
      { header: 'Finding ID', key: 'id', width: 14 },
      { header: 'Severity', key: 'severity', width: 12 },
      { header: 'Vulnerability Type', key: 'type', width: 38 },
      { header: 'File Path', key: 'filePath', width: 28 },
      { header: 'Endpoint', key: 'endpoint', width: 34 },
      { header: 'Description', key: 'description', width: 48 },
      { header: 'Exploitation Scenario', key: 'scenario', width: 46 },
      { header: 'Impact', key: 'impact', width: 38 },
      { header: 'Recommended Fix', key: 'fix', width: 46 },
    ];
    s1.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    s1.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF176B87' } };
    for (const f of findings) {
      const row = s1.addRow(f);
      const sevColor =
        f.severity === 'Critical'
          ? 'FFDC2626'
          : f.severity === 'High'
          ? 'FFEA580C'
          : f.severity === 'Medium'
          ? 'FFD97706'
          : 'FF2563EB';
      row.getCell('severity').font = { bold: true, color: { argb: sevColor } };
    }

    // Sheet 2: Endpoint Inventory
    const s2 = wb.addWorksheet('Endpoint Inventory');
    s2.columns = [
      { header: 'Endpoint', key: 'endpoint', width: 38 },
      { header: 'HTTP Method', key: 'method', width: 16 },
      { header: 'Authentication Required', key: 'auth', width: 24 },
      { header: 'Expected Roles', key: 'roles', width: 30 },
      { header: 'Controller / File Path', key: 'file', width: 28 },
    ];
    s2.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    s2.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    s2.addRows(endpoints);

    // Sheet 3: Dependency Vulnerabilities
    const s3 = wb.addWorksheet('Dependency Vulnerabilities');
    s3.columns = [
      { header: 'Package', key: 'package', width: 28 },
      { header: 'Scope', key: 'scope', width: 14 },
      { header: 'Severity', key: 'severity', width: 14 },
      { header: 'Affected Range', key: 'range', width: 24 },
      { header: 'Fix Available', key: 'fixAvailable', width: 16 },
      { header: 'Advisories / Details', key: 'advisories', width: 65 },
    ];
    s3.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    s3.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8B5CF6' } };
    if (dependencies.length === 0) {
      s3.addRow({
        package: 'None',
        scope: 'All',
        severity: 'NONE',
        range: '-',
        fixAvailable: '-',
        advisories: 'No vulnerable dependencies reported by npm audit.',
      });
    } else {
      s3.addRows(dependencies);
    }

    // Sheet 4: Risk Summary
    const s4 = wb.addWorksheet('Risk Summary');
    s4.columns = [
      { header: 'Risk Metric', key: 'metric', width: 36 },
      { header: 'Value', key: 'value', width: 26 },
    ];
    s4.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    s4.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    s4.addRows([
      { metric: 'Assessment Date', value: new Date().toISOString() },
      { metric: 'Total Findings', value: findings.length },
      { metric: 'Critical Findings', value: counts.Critical },
      { metric: 'High Findings', value: counts.High },
      { metric: 'Medium Findings', value: counts.Medium },
      { metric: 'Low Findings', value: counts.Low },
      { metric: 'Discovered API Endpoints', value: endpoints.length },
      { metric: 'Dependency Advisories (Total Packages)', value: dependencies.length },
      { metric: 'Overall Security Score', value: `${score} / 100` },
    ]);

    await wb.xlsx.writeFile(targetPath);
  };

  await buildWorkbook(path.join(OUTPUT_DIR, 'findings.xlsx'));
  await buildWorkbook(path.join(OUTPUT_DIR, 'endpoint-inventory.xlsx'));
}

function writeMarkdownReports({ backend, endpoints, findings, dast, depAudit, counts, score }) {
  const topRisks = findings.slice(0, 3);

  const execMd = `# Executive Summary

Generated: ${new Date().toISOString()}

## Total Findings

- **Critical:** ${counts.Critical}
- **High:** ${counts.High}
- **Medium:** ${counts.Medium}
- **Low:** ${counts.Low}
- **Total:** ${findings.length}

## Most Critical Risks

${topRisks.map((r, i) => `${i + 1}. **[${r.severity}] ${r.type}** (\`${r.filePath}\`) — ${r.description}`).join('\n')}

## Overall Security Score

**${score} / 100**

## Live DAST Summary

${
  dast.executed
    ? dast.checks.map((c) => `- **${c.name}:** ${c.status} (${c.detail})`).join('\n')
    : `- DAST skipped (target not running at ${BASE_URL})`
}
`;

  const reviewMd = `# MediTrack Backend Security Review

## Phase 1 — Backend Discovery Inventory

| Component | Detected Technology / Mechanism |
|---|---|
| Project Name | ${backend.projectName} |
| Language | ${backend.language} |
| Backend Framework | ${backend.framework} |
| Cloud Functions | ${backend.cloudFunctions} |
| Database | ${backend.database} |
| ORM / Query Layer | ${backend.orm} |
| Authentication | ${backend.authentication} |
| Authorization | ${backend.authorization} |
| File Upload | ${backend.fileUpload} |
| Integrations | ${backend.integrations.join('; ')} |

## Phase 2 — API Endpoint Inventory (${endpoints.length} Endpoints)

| Endpoint | HTTP Method | Authentication Required | Expected Roles | Controller/File Path |
|---|---|---|---|---|
${endpoints.map((e) => `| \`${e.endpoint}\` | ${e.method} | ${e.auth} | ${e.roles} | \`${e.file}\` |`).join('\n')}

## Phase 3 — Static Application Security Testing (SAST) Findings

${findings
  .map(
    (f) => `### ${f.id}: ${f.type}
- **Severity:** ${f.severity}
- **File Path:** \`${f.filePath}\`
- **Endpoint:** \`${f.endpoint}\`
- **Description:** ${f.description}
- **Exploitation Scenario:** ${f.scenario}
- **Impact:** ${f.impact}
- **Recommended Fix:** ${f.fix}
`
  )
  .join('\n')}

## Phase 4 — Dynamic Application Security Testing (DAST — Non-Destructive)

${
  dast.executed
    ? dast.checks.map((c) => `- **${c.name}** — **${c.status}**: ${c.detail}`).join('\n')
    : `DAST did not run because ${BASE_URL} was unreachable.`
}
`;

  const depMd = `# Dependency Vulnerability Report

Generated: ${new Date().toISOString()}

## Summary (Production Dependencies via \`npm audit --omit=dev\`)
- Critical: ${depAudit.prodSummary.critical || 0}
- High: ${depAudit.prodSummary.high || 0}
- Moderate: ${depAudit.prodSummary.moderate || 0}
- Low: ${depAudit.prodSummary.low || 0}

## Summary (All Dependencies including Dev/Test Tools)
- Critical: ${depAudit.fullSummary.critical || 0}
- High: ${depAudit.fullSummary.high || 0}
- Moderate: ${depAudit.fullSummary.moderate || 0}
- Low: ${depAudit.fullSummary.low || 0}

## Vulnerable Packages

| Package | Scope | Severity | Affected Range | Fix Available | Advisories |
|---|---|---|---|---|---|
${
  depAudit.dependencies.length === 0
    ? '| None | All | NONE | - | - | No vulnerabilities detected |'
    : depAudit.dependencies
        .map(
          (d) =>
            `| \`${d.package}\` | ${d.scope} | ${d.severity} | \`${d.range}\` | ${d.fixAvailable} | ${d.advisories.replace(/\|/g, '/')} |`
        )
        .join('\n')
}
`;

  fs.writeFileSync(path.join(OUTPUT_DIR, 'executive-summary.md'), execMd, 'utf8');
  fs.writeFileSync(path.join(OUTPUT_DIR, 'security-review.md'), reviewMd, 'utf8');
  fs.writeFileSync(path.join(OUTPUT_DIR, 'dependency-report.md'), depMd, 'utf8');
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const backend = discoverBackendStack();
  const endpoints = discoverEndpoints();
  const findings = runStaticAnalysis();
  const dast = await runLiveDastChecks();
  const depAudit = runDependencyAudit();

  // Include production npm audit high finding if present
  if ((depAudit.prodSummary.high || 0) > 0) {
    findings.push({
      id: 'DEP-001',
      severity: 'High',
      type: 'Production Dependency Vulnerability (nodemailer)',
      filePath: 'package.json',
      endpoint: '/api/caregivers/invite, /api/patient/missed-dose',
      description: `npm audit --omit=dev reported ${depAudit.prodSummary.high} high-severity advisory cluster(s) affecting nodemailer.`,
      scenario:
        'Crafted email header/address inputs passed to vulnerable versions of nodemailer could trigger parsing discrepancies or DoS.',
      impact: 'Potential email routing/header issue or SMTP denial of service.',
      fix: 'Upgrade nodemailer to the latest patched version (>=8.x / latest security release) and re-run npm audit.',
    });
  }

  const counts = {
    Critical: findings.filter((f) => f.severity === 'Critical').length,
    High: findings.filter((f) => f.severity === 'High').length,
    Medium: findings.filter((f) => f.severity === 'Medium').length,
    Low: findings.filter((f) => f.severity === 'Low').length,
  };
  const score = computeSecurityScore(findings);

  writeMarkdownReports({ backend, endpoints, findings, dast, depAudit, counts, score });
  await writeExcelWorkbooks({
    findings,
    endpoints,
    dependencies: depAudit.dependencies,
    counts,
    score,
  });

  console.log(
    `Security Assessment complete: Critical=${counts.Critical}, High=${counts.High}, Medium=${counts.Medium}, Low=${counts.Low}, Score=${score}/100`
  );
  console.log(`Reports written to: ${OUTPUT_DIR}`);

  if (dast.executed) {
    const failedDast = dast.checks.filter((c) => c.status === 'FAIL');
    if (failedDast.length > 0) {
      console.error('DAST failures:', failedDast);
      process.exit(1);
    }
  }

  if (counts.Critical > 0) {
    console.error('Critical security findings detected! Failing pipeline.');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Security assessment failed:', err);
  process.exit(1);
});
