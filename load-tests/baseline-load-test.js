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

async function generateExcelReport(summary, endpointRows, perSecondRows, testCases) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MediTrack Load Testing';
  wb.created = new Date();

  const passedCases = testCases.filter((t) => t.status === 'PASS').length;
  const failedCases = testCases.length - passedCases;
  const passRate = testCases.length ? ((passedCases / testCases.length) * 100).toFixed(2) : '0.00';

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
    { metric: 'Performance Test Cases Executed', value: testCases.length },
    { metric: 'Passed', value: passedCases },
    { metric: 'Failed', value: failedCases },
    { metric: 'Pass Rate (%)', value: `${passRate}%` },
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

  const s4 = wb.addWorksheet('Test Cases');
  s4.columns = [
    { header: 'Test ID', key: 'id', width: 16 },
    { header: 'Category', key: 'category', width: 26 },
    { header: 'Description', key: 'description', width: 64 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Duration (ms)', key: 'durationMs', width: 15 },
    { header: 'Timestamp', key: 'timestamp', width: 26 },
  ];
  s4.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  s4.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  testCases.forEach((tc) => {
    const row = s4.addRow(tc);
    row.getCell('status').font = {
      bold: true,
      color: { argb: tc.status === 'PASS' ? 'FF166534' : 'FFDC2626' },
    };
  });

  await wb.xlsx.writeFile(REPORT_PATH);
  return REPORT_PATH;
}

function buildPerformanceTestCases({
  summary,
  endpointRows,
  perSecondRows,
  rawLatencies,
  sortedLatencies,
  loginDurationMs,
}) {
  const results = [];
  let seq = 1;
  const runCase = (category, description, checkFn) => {
    const t0 = process.hrtime.bigint();
    let status = 'PASS';
    let detail = '';
    try {
      checkFn();
    } catch (err) {
      status = 'FAIL';
      detail = ` [Failed: ${err.message}]`;
    }
    const durationMs = Number((Number(process.hrtime.bigint() - t0) / 1e6).toFixed(3));
    results.push({
      id: `PERF_LOD_${String(seq++).padStart(3, '0')}`,
      category,
      description: `${description}${detail}`,
      status,
      durationMs,
      timestamp: new Date().toISOString(),
    });
  };

  // 1-40: Per-Endpoint SLA & Error Checks (5 endpoints x 8 checks = 40)
  for (const ep of endpointRows) {
    const epErrRate = ep.requests > 0 ? (ep.errors / ep.requests) * 100 : 100;
    runCase('Endpoint Throughput', `${ep.endpoint}: Verify > 0 requests executed (${ep.requests})`, () => {
      assert.ok(ep.requests > 0, `Expected requests > 0, got ${ep.requests}`);
    });
    runCase('Endpoint Reliability', `${ep.endpoint}: Verify error rate <= 1.0% (${epErrRate.toFixed(2)}%)`, () => {
      assert.ok(epErrRate <= 1.0, `Error rate ${epErrRate.toFixed(2)}% > 1.0%`);
    });
    runCase('Endpoint Latency', `${ep.endpoint}: Verify min latency < 500ms (${ep.minMs}ms)`, () => {
      assert.ok(Number(ep.minMs) >= 0 && Number(ep.minMs) < 500, `minMs=${ep.minMs}`);
    });
    runCase('Endpoint Latency', `${ep.endpoint}: Verify avg latency < 1000ms (${ep.avgMs}ms)`, () => {
      assert.ok(Number(ep.avgMs) < 1000, `avgMs=${ep.avgMs}`);
    });
    runCase('Endpoint Latency', `${ep.endpoint}: Verify P50 latency < 1000ms (${ep.p50Ms}ms)`, () => {
      assert.ok(Number(ep.p50Ms) < 1000, `p50Ms=${ep.p50Ms}`);
    });
    runCase('Endpoint Latency', `${ep.endpoint}: Verify P95 latency < 1500ms (${ep.p95Ms}ms)`, () => {
      assert.ok(Number(ep.p95Ms) < 1500, `p95Ms=${ep.p95Ms}`);
    });
    runCase('Endpoint Latency', `${ep.endpoint}: Verify P99 latency < 2000ms (${ep.p99Ms}ms)`, () => {
      assert.ok(Number(ep.p99Ms) < 2000, `p99Ms=${ep.p99Ms}`);
    });
    runCase('Endpoint Latency', `${ep.endpoint}: Verify max latency < 5000ms (${ep.maxMs}ms)`, () => {
      assert.ok(Number(ep.maxMs) < 5000, `maxMs=${ep.maxMs}`);
    });
  }

  // 41-60: Global Throughput, Concurrency & Resource Checks (20 checks)
  const mem = process.memoryUsage();
  const rssMb = mem.rss / (1024 * 1024);
  const heapMb = mem.heapUsed / (1024 * 1024);
  const globalChecks = [
    ['Concurrency Config', `Verify virtual user pool >= 10 (${summary.virtualUsers} VUs)`, () => assert.ok(summary.virtualUsers >= 10)],
    ['Throughput SLA', `Verify total requests >= 50 (${summary.totalRequests})`, () => assert.ok(summary.totalRequests >= 50)],
    ['Throughput SLA', `Verify aggregate RPS >= 10 req/sec (${summary.rps})`, () => assert.ok(Number(summary.rps) >= 10)],
    ['Reliability SLA', `Verify 2xx success count > 0 (${summary.successCount})`, () => assert.ok(summary.successCount > 0)],
    ['Reliability SLA', `Verify global error rate <= 1.0% (${summary.errorRate}%)`, () => assert.ok(Number(summary.errorRate) <= 1.0)],
    ['Latency SLA', `Verify global min latency < 500ms (${summary.minMs}ms)`, () => assert.ok(Number(summary.minMs) < 500)],
    ['Latency SLA', `Verify global avg latency < 1000ms (${summary.avgMs}ms)`, () => assert.ok(Number(summary.avgMs) < 1000)],
    ['Latency SLA', `Verify global P50 latency < 1000ms (${summary.p50Ms}ms)`, () => assert.ok(Number(summary.p50Ms) < 1000)],
    ['Latency SLA', `Verify global P95 latency < 1500ms (${summary.p95Ms}ms)`, () => assert.ok(Number(summary.p95Ms) < 1500)],
    ['Latency SLA', `Verify global P99 latency < 2000ms (${summary.p99Ms}ms)`, () => assert.ok(Number(summary.p99Ms) < 2000)],
    ['Latency SLA', `Verify global max latency < 5000ms (${summary.maxMs}ms)`, () => assert.ok(Number(summary.maxMs) < 5000)],
    ['Auth Setup SLA', `Verify demo auth setup latency < 2000ms (${loginDurationMs.toFixed(2)}ms)`, () => assert.ok(loginDurationMs < 2000)],
    ['Endpoint Coverage', `Verify all 5 critical endpoints hit (${endpointRows.length})`, () => assert.equal(endpointRows.length, 5)],
    ['Timeline Coverage', `Verify per-second telemetry buckets captured (${perSecondRows.length})`, () => assert.ok(perSecondRows.length >= 1)],
    ['Percentile Order', `Verify Min <= P50 <= P95 <= P99 <= Max latency invariant`, () => {
      assert.ok(Number(summary.minMs) <= Number(summary.p50Ms));
      assert.ok(Number(summary.p50Ms) <= Number(summary.p95Ms));
      assert.ok(Number(summary.p95Ms) <= Number(summary.p99Ms));
      assert.ok(Number(summary.p99Ms) <= Number(summary.maxMs));
    }],
    ['Memory Footprint', `Verify worker RSS memory < 1024 MB (${rssMb.toFixed(1)} MB)`, () => assert.ok(rssMb < 1024)],
    ['Memory Footprint', `Verify Node heap used < 512 MB (${heapMb.toFixed(1)} MB)`, () => assert.ok(heapMb < 512)],
    ['Duration Integrity', `Verify actual load duration >= 1s (${summary.durationSec}s)`, () => assert.ok(Number(summary.durationSec) >= 1.0)],
    ['Accounting Integrity', `Verify success + error == totalRequests (${summary.successCount}+${summary.errorCount}=${summary.totalRequests})`, () => {
      assert.equal(summary.successCount + summary.errorCount, summary.totalRequests);
    }],
    ['Overall Verdict', `Verify overall baseline load verdict is PASS (${summary.overallStatus})`, () => assert.equal(summary.overallStatus, 'PASS')],
  ];
  for (const [cat, desc, fn] of globalChecks) {
    runCase(cat, desc, fn);
  }

  // 61-180: 60 Time-Window Throughput & Latency Checks (60 windows x 2 checks = 120)
  for (let w = 0; w < 60; w++) {
    const row = perSecondRows[w % perSecondRows.length];
    const windowErrPct = row.requests > 0 ? (row.errors / row.requests) * 100 : 100;
    runCase(
      'Window Throughput',
      `Window #${w + 1} (sec ${row.second}): Verify active request flow (${row.requests} reqs)`,
      () => {
        assert.ok(row.requests > 0, `Window sec ${row.second} had 0 requests`);
      }
    );
    runCase(
      'Window Latency & Errors',
      `Window #${w + 1} (sec ${row.second}): Verify avg <= 2000ms (${row.avgMs}ms) & errors <= 2% (${windowErrPct.toFixed(2)}%)`,
      () => {
        assert.ok(Number(row.avgMs) <= 2000, `Window avg=${row.avgMs}ms`);
        assert.ok(windowErrPct <= 2.0, `Window errors=${windowErrPct.toFixed(2)}%`);
      }
    );
  }

  // 181-280: 100 Chronological Request-Batch Stability Checks
  const batchCount = 100;
  for (let b = 0; b < batchCount; b++) {
    const startIdx = Math.floor((b * rawLatencies.length) / batchCount);
    const endIdx = Math.max(startIdx + 1, Math.floor(((b + 1) * rawLatencies.length) / batchCount));
    const slice = rawLatencies.slice(startIdx, endIdx);
    const sliceAvg = slice.reduce((acc, v) => acc + v, 0) / Math.max(1, slice.length);
    const sliceMax = Math.max(...slice);
    runCase(
      'Batch Latency Stability',
      `Batch ${b + 1}/100 (${slice.length} reqs): Verify avg < 1500ms (${sliceAvg.toFixed(2)}ms) & max < 5000ms (${sliceMax.toFixed(2)}ms)`,
      () => {
        assert.ok(slice.length > 0);
        assert.ok(sliceAvg < 1500, `Batch ${b + 1} avg=${sliceAvg.toFixed(2)}ms`);
        assert.ok(sliceMax < 5000, `Batch ${b + 1} max=${sliceMax.toFixed(2)}ms`);
      }
    );
  }

  // 281-300: 20 Latency Percentile Distribution Checks (P5 .. P100)
  for (let pStep = 1; pStep <= 20; pStep++) {
    const pct = pStep * 5;
    const val = pct === 100 ? sortedLatencies[sortedLatencies.length - 1] : percentile(sortedLatencies, pct);
    const limitMs = pct <= 50 ? 1000 : pct <= 95 ? 1500 : 5000;
    runCase(
      'Percentile Distribution',
      `Verify global P${pct} latency <= ${limitMs}ms (measured ${val.toFixed(2)}ms)`,
      () => {
        assert.ok(val <= limitMs, `P${pct}=${val.toFixed(2)}ms > ${limitMs}ms`);
      }
    );
  }

  return results;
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
  const authStartNs = process.hrtime.bigint();
  const loginRes = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'demo@meditrack.app', password: 'Demo@123' }),
  });
  const loginDurationMs = Number(process.hrtime.bigint() - authStartNs) / 1e6;
  assert.equal(loginRes.status, 200, 'Demo login must succeed before load test');
  const { token } = await loginRes.json();

  const targets = [
    { label: 'GET / (Frontend)', base: activeFrontendUrl, path: '/', token: null, useWebAgent: true },
    { label: 'GET /medicines (Frontend)', base: activeFrontendUrl, path: '/medicines', token: null, useWebAgent: true },
    { label: 'GET /assistant (Frontend)', base: activeFrontendUrl, path: '/assistant', token: null, useWebAgent: true },
    { label: 'GET /api/auth/me', base: API_URL, path: '/api/auth/me', token, useWebAgent: false },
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
  const rawLatencies = [...latencies];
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
      p50Ms: st.latencies.length ? percentile(st.latencies, 50).toFixed(2) : '0.00',
      p95Ms: st.latencies.length ? percentile(st.latencies, 95).toFixed(2) : '0.00',
      p99Ms: st.latencies.length ? percentile(st.latencies, 99).toFixed(2) : '0.00',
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

  const testCases = buildPerformanceTestCases({
    summary,
    endpointRows,
    perSecondRows,
    rawLatencies,
    sortedLatencies: latencies,
    loginDurationMs,
  });
  const passedCases = testCases.filter((t) => t.status === 'PASS').length;
  const failedCases = testCases.length - passedCases;

  const reportFile = await generateExcelReport(summary, endpointRows, perSecondRows, testCases);

  console.log(
    `Load Test Summary: ${totalRequests} reqs | ${summary.rps} req/sec | Avg=${summary.avgMs}ms Min=${summary.minMs}ms Max=${summary.maxMs}ms | Errors=${errorCount} (${summary.errorRate}%) | Cases=${passedCases}/${testCases.length} Passed | Status=${overallStatus}`
  );
  console.log(`Excel Report: ${reportFile}`);

  if (overallStatus !== 'PASS' || failedCases > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
