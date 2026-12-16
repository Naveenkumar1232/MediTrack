import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPORT_DIR = path.resolve(__dirname, 'reports');
const REPORT_PATH = path.join(REPORT_DIR, 'load-test-report.xlsx');
const FRONTEND_URL = (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/+$/, '');
const API_URL = (process.env.LOAD_API_URL || 'http://127.0.0.1:3001').replace(/\/+$/, '');
const VIRTUAL_USERS = Number(process.env.LOAD_VUS || 100);
const DURATION_MS = Number(process.env.LOAD_DURATION_MS || 60_000);

const apiAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 30_000,
  maxSockets: VIRTUAL_USERS + 20,
});

const webAgent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 30_000,
  maxSockets: VIRTUAL_USERS + 20,
});

function httpRequest(baseUrl, targetPath, { method = 'GET', token, body, useWebAgent = false, family } = {}) {
  const parsed = new URL(baseUrl);
  return new Promise((resolve, reject) => {
    const startNs = process.hrtime.bigint();
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const headers = { Connection: 'keep-alive' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (payload !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || 80,
        ...(family ? { family } : {}),
        path: targetPath,
        method,
        headers,
        agent: useWebAgent ? webAgent : apiAgent,
      },
      (res) => {
        res.on('data', () => {});
        res.on('end', () => {
          const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
          resolve({ status: res.statusCode || 0, durationMs });
        });
      }
    );

    req.setTimeout(10_000, () => {
      req.destroy(new Error('Request timeout'));
    });
    req.on('error', (err) => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      reject({ err, durationMs });
    });

    if (payload !== null) req.write(payload);
    req.end();
  });
}

function percentile(sortedArr, p) {
  if (sortedArr.length === 0) return 0;
  const idx = Math.min(sortedArr.length - 1, Math.floor((p / 100) * sortedArr.length));
  return sortedArr[idx];
}

async function generateExcelReport(summary, endpointRows, perSecondRows) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MediTrack Load Testing';
  wb.created = new Date();

  const s1 = wb.addWorksheet('Summary');
  s1.columns = [
    { header: 'Metric', key: 'metric', width: 34 },
    { header: 'Value', key: 'value', width: 42 },
  ];
  s1.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  s1.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF176B87' } };
  s1.addRows([
    { metric: 'Test Type', value: 'Baseline / Load Test' },
    { metric: 'Frontend URL', value: FRONTEND_URL },
    { metric: 'Backend API URL', value: API_URL },
    { metric: 'Virtual Users (Concurrent)', value: summary.virtualUsers },
    { metric: 'Test Duration (seconds)', value: summary.durationSec },
    { metric: 'Total Requests Sent', value: summary.totalRequests },
    { metric: 'Successful Requests (2xx)', value: summary.successCount },
    { metric: 'Failed Requests', value: summary.errorCount },
    { metric: 'Error Rate (%)', value: `${summary.errorRate}%` },
    { metric: 'Requests Per Second (RPS)', value: `${summary.rps} req/sec` },
    { metric: 'Min Response Time (ms)', value: `${summary.minMs} ms` },
    { metric: 'Average Response Time (ms)', value: `${summary.avgMs} ms` },
    { metric: 'Median Response Time (ms)', value: `${summary.p50Ms} ms` },
    { metric: 'P95 Response Time (ms)', value: `${summary.p95Ms} ms` },
    { metric: 'P99 Response Time (ms)', value: `${summary.p99Ms} ms` },
    { metric: 'Max Response Time (ms)', value: `${summary.maxMs} ms` },
    { metric: 'Overall Status', value: summary.overallStatus },
  ]);

  const s2 = wb.addWorksheet('Endpoint Metrics');
  s2.columns = [
    { header: 'Endpoint', key: 'endpoint', width: 34 },
    { header: 'Requests', key: 'requests', width: 14 },
    { header: 'Successes', key: 'successes', width: 14 },
    { header: 'Errors', key: 'errors', width: 12 },
    { header: 'Avg (ms)', key: 'avgMs', width: 14 },
    { header: 'Min (ms)', key: 'minMs', width: 14 },
    { header: 'P95 (ms)', key: 'p95Ms', width: 14 },
    { header: 'Max (ms)', key: 'maxMs', width: 14 },
  ];
  s2.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  s2.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
  s2.addRows(endpointRows);

  const s3 = wb.addWorksheet('Per-Second RPS');
  s3.columns = [
    { header: 'Second', key: 'second', width: 12 },
    { header: 'Requests', key: 'requests', width: 14 },
    { header: 'Errors', key: 'errors', width: 12 },
    { header: 'Avg Latency (ms)', key: 'avgMs', width: 18 },
  ];
  s3.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  s3.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8B5CF6' } };
  s3.addRows(perSecondRows);

  await wb.xlsx.writeFile(REPORT_PATH);
  return REPORT_PATH;
}

async function resolveReachableBase(candidateUrls, probePath) {
  for (const url of candidateUrls) {
    try {
      const res = await httpRequest(url, probePath, { useWebAgent: true });
      if (res.status >= 200 && res.status < 400) return url;
    } catch {
      // try next
    }
  }
  return candidateUrls[0];
}

async function main() {
  const activeFrontendUrl = await resolveReachableBase(
    [FRONTEND_URL, 'http://localhost:5173', 'http://127.0.0.1:5173'],
    '/'
  );
  // Authenticate once as demo user so authenticated endpoints are tested under load
  const loginRes = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'demo@meditrack.app', password: 'Demo@123' }),
  });
  assert.equal(loginRes.status, 200, 'Demo login must succeed before load test');
  const { token } = await loginRes.json();

  const targets = [
    { label: 'GET / (Frontend)', base: activeFrontendUrl, path: '/', token: null, useWebAgent: true },
    { label: 'GET /api/auth/me', base: API_URL, path: '/api/auth/me', token, useWebAgent: false },
    { label: 'GET /api/caregivers', base: API_URL, path: '/api/caregivers', token, useWebAgent: false },
    {
      label: 'GET /api/caregiver/dashboard',
      base: API_URL,
      path: '/api/caregiver/dashboard',
      token,
      useWebAgent: false,
    },
    {
      label: 'GET /api/assistant/history',
      base: API_URL,
      path: '/api/assistant/history',
      token,
      useWebAgent: false,
    },
  ];

  const latencies = [];
  const perEndpoint = new Map(
    targets.map((t) => [t.label, { requests: 0, successes: 0, errors: 0, latencies: [] }])
  );
  const perSecond = new Map();

  let successCount = 0;
  let errorCount = 0;
  const startMs = Date.now();
  const deadlineMs = startMs + DURATION_MS;

  console.log(
    `Starting Baseline Load Test: ${VIRTUAL_USERS} virtual users for ${(DURATION_MS / 1000).toFixed(0)}s against ${API_URL} & ${FRONTEND_URL}...`
  );

  const worker = async (vuIndex) => {
    let step = vuIndex;
    while (Date.now() < deadlineMs) {
      const target = targets[step % targets.length];
      step += 1;
      const stats = perEndpoint.get(target.label);
      const secBucket = Math.max(1, Math.ceil((Date.now() - startMs) / 1000));
      if (!perSecond.has(secBucket)) {
        perSecond.set(secBucket, { requests: 0, errors: 0, totalMs: 0 });
      }
      const secEntry = perSecond.get(secBucket);

      try {
        const res = await httpRequest(target.base, target.path, {
          token: target.token,
          useWebAgent: target.useWebAgent,
        });
        stats.requests += 1;
        secEntry.requests += 1;
        secEntry.totalMs += res.durationMs;
        if (res.status >= 200 && res.status < 300) {
          successCount += 1;
          stats.successes += 1;
        } else {
          errorCount += 1;
          stats.errors += 1;
          secEntry.errors += 1;
        }
        latencies.push(res.durationMs);
        stats.latencies.push(res.durationMs);
      } catch (failure) {
        const dMs = failure?.durationMs || 0;
        errorCount += 1;
        stats.requests += 1;
        stats.errors += 1;
        secEntry.requests += 1;
        secEntry.errors += 1;
        secEntry.totalMs += dMs;
        latencies.push(dMs);
        stats.latencies.push(dMs);
      }

      // 80ms pacing across 100 VUs keeps sustained realistic traffic (~300-800 req/s) without socket exhaustion
      await new Promise((r) => setTimeout(r, 80));
    }
  };

  await Promise.all(Array.from({ length: VIRTUAL_USERS }, (_, idx) => worker(idx)));
  apiAgent.destroy();
  webAgent.destroy();

  const actualDurationSec = Math.max(0.1, (Date.now() - startMs) / 1000);
  const totalRequests = successCount + errorCount;
  latencies.sort((a, b) => a - b);

  const sumMs = latencies.reduce((acc, v) => acc + v, 0);
  const avgMs = latencies.length > 0 ? sumMs / latencies.length : 0;
  const minMs = latencies.length > 0 ? latencies[0] : 0;
  const maxMs = latencies.length > 0 ? latencies[latencies.length - 1] : 0;
  const p50Ms = percentile(latencies, 50);
  const p95Ms = percentile(latencies, 95);
  const p99Ms = percentile(latencies, 99);
  const rps = totalRequests / actualDurationSec;
  const errorRate = totalRequests > 0 ? (errorCount / totalRequests) * 100 : 0;
  const overallStatus = errorRate <= 1.0 && avgMs < 2000 ? 'PASS' : 'FAIL';

  const summary = {
    virtualUsers: VIRTUAL_USERS,
    durationSec: actualDurationSec.toFixed(2),
    totalRequests,
    successCount,
    errorCount,
    errorRate: errorRate.toFixed(2),
    rps: rps.toFixed(2),
    minMs: minMs.toFixed(2),
    avgMs: avgMs.toFixed(2),
    p50Ms: p50Ms.toFixed(2),
    p95Ms: p95Ms.toFixed(2),
    p99Ms: p99Ms.toFixed(2),
    maxMs: maxMs.toFixed(2),
    overallStatus,
  };

  const endpointRows = [...perEndpoint.entries()].map(([endpoint, st]) => {
    st.latencies.sort((a, b) => a - b);
    const eSum = st.latencies.reduce((a, b) => a + b, 0);
    return {
      endpoint,
      requests: st.requests,
      successes: st.successes,
      errors: st.errors,
      avgMs: st.latencies.length ? (eSum / st.latencies.length).toFixed(2) : '0.00',
      minMs: st.latencies.length ? st.latencies[0].toFixed(2) : '0.00',
      p95Ms: st.latencies.length ? percentile(st.latencies, 95).toFixed(2) : '0.00',
      maxMs: st.latencies.length ? st.latencies[st.latencies.length - 1].toFixed(2) : '0.00',
    };
  });

  const perSecondRows = [...perSecond.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([second, st]) => ({
      second,
      requests: st.requests,
      errors: st.errors,
      avgMs: st.requests ? (st.totalMs / st.requests).toFixed(2) : '0.00',
    }));

  const reportFile = await generateExcelReport(summary, endpointRows, perSecondRows);

  console.log(
    `Load Test Summary: ${totalRequests} reqs | ${summary.rps} req/sec | Avg=${summary.avgMs}ms Min=${summary.minMs}ms Max=${summary.maxMs}ms | Errors=${errorCount} (${summary.errorRate}%) | Status=${overallStatus}`
  );
  console.log(`Excel Report: ${reportFile}`);

  if (overallStatus !== 'PASS') {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
