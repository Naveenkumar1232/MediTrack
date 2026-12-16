import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(__dirname, 'meditrack-master-test-report.xlsx');

const SUITES = [
  {
    key: 'selenium',
    sheetName: 'Selenium - Website Tests',
    filePath: path.join(ROOT_DIR, 'selenium-tests', 'reports', 'selenium-login-test-report.xlsx'),
  },
  {
    key: 'appium',
    sheetName: 'Appium - Android Tests',
    filePath: path.join(ROOT_DIR, 'appium-tests', 'reports', 'appium-mobile-test-report.xlsx'),
  },
  {
    key: 'unit',
    sheetName: 'Unit Tests - API',
    filePath: path.join(ROOT_DIR, 'unit-tests', 'reports', 'unit-api-test-report.xlsx'),
  },
  {
    key: 'validation',
    sheetName: 'Validation Tests',
    filePath: path.join(ROOT_DIR, 'validation-tests', 'reports', 'validation-test-report.xlsx'),
  },
  {
    key: 'load',
    sheetName: 'Load Testing - Performance',
    filePath: path.join(ROOT_DIR, 'load-tests', 'reports', 'load-test-report.xlsx'),
  },
];

function extractSummaryMap(summarySheet) {
  const map = new Map();
  if (!summarySheet) return map;
  for (let r = 1; r <= summarySheet.rowCount; r += 1) {
    const key = String(summarySheet.getRow(r).getCell(1).value ?? '').trim();
    const val = summarySheet.getRow(r).getCell(2).value;
    if (key) map.set(key, val);
  }
  return map;
}

function parseDurationMs(summaryMap, rows) {
  const msRaw = summaryMap.get('Duration (ms)');
  if (msRaw !== undefined && msRaw !== null && !Number.isNaN(Number(msRaw))) {
    return Math.round(Number(msRaw));
  }
  const secRaw = summaryMap.get('Total Duration (s)') ?? summaryMap.get('Test Duration (seconds)');
  if (secRaw !== undefined && secRaw !== null && !Number.isNaN(Number(secRaw))) {
    return Math.round(Number(secRaw) * 1000);
  }
  const summed = rows.reduce((acc, row) => acc + (Number(row.durationMs) || 0), 0);
  return Math.round(summed);
}

function readSuiteWorkbook(suite) {
  if (!fs.existsSync(suite.filePath)) {
    throw new Error(`Missing suite Excel report for "${suite.sheetName}": ${suite.filePath}`);
  }
  return (async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(suite.filePath);
    const summaryMap = extractSummaryMap(wb.getWorksheet('Summary'));
    const casesSheet = wb.getWorksheet('Test Cases');
    if (!casesSheet || casesSheet.rowCount < 2) {
      throw new Error(`Worksheet "Test Cases" missing or empty in ${suite.filePath}`);
    }

    const headerRow = casesSheet.getRow(1).values.slice(1).map((v) => String(v ?? '').trim());
    const colIdx = (name) => headerRow.findIndex((h) => h.toLowerCase() === name.toLowerCase()) + 1;

    const idCol = colIdx('Test ID');
    const catCol = colIdx('Category');
    const descCol = colIdx('Description');
    const scenarioCol = colIdx('Test Scenario');
    const profileCol = colIdx('Mobile Device Profile');
    const expectedCol = colIdx('Expected Result');
    const statusCol = colIdx('Status');
    const durationCol = colIdx('Duration (ms)');
    const timestampCol = colIdx('Timestamp');

    const fallbackTimestamp = String(
      summaryMap.get('Executed At') || new Date().toISOString().replace('T', ' ').slice(0, 19)
    );

    const rows = [];
    for (let r = 2; r <= casesSheet.rowCount; r += 1) {
      const row = casesSheet.getRow(r);
      const id = String(row.getCell(idCol > 0 ? idCol : 1).value ?? '').trim();
      if (!id) continue;
      const category = String(row.getCell(catCol > 0 ? catCol : 2).value ?? '').trim();

      let description = '';
      if (descCol > 0) {
        description = String(row.getCell(descCol).value ?? '').trim();
      } else {
        const scenario = scenarioCol > 0 ? String(row.getCell(scenarioCol).value ?? '').trim() : '';
        const profile = profileCol > 0 ? String(row.getCell(profileCol).value ?? '').trim() : '';
        const expected = expectedCol > 0 ? String(row.getCell(expectedCol).value ?? '').trim() : '';
        description = [profile ? `[${profile}]` : '', scenario, expected ? `(${expected})` : '']
          .filter(Boolean)
          .join(' ');
      }

      const status = String(row.getCell(statusCol > 0 ? statusCol : headerRow.length).value ?? '')
        .trim()
        .toUpperCase();
      const durationMs = Number(row.getCell(durationCol > 0 ? durationCol : 0).value ?? 0) || 0;
      const timestamp =
        timestampCol > 0 && row.getCell(timestampCol).value
          ? String(row.getCell(timestampCol).value).trim()
          : fallbackTimestamp;

      rows.push({
        id,
        category,
        description,
        status: status === 'PASS' ? 'PASS' : 'FAIL',
        durationMs,
        timestamp,
      });
    }

    const total = rows.length;
    const passed = rows.filter((r) => r.status === 'PASS').length;
    const failed = total - passed;
    const passRate = total > 0 ? passed / total : 0;
    const executionDurationMs = parseDurationMs(summaryMap, rows);

    return {
      ...suite,
      total,
      passed,
      failed,
      passRate,
      executionDurationMs,
      rows,
    };
  })();
}

function styleHeaderRow(row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
  row.alignment = { vertical: 'middle', horizontal: 'left' };
  row.height = 24;
}

async function main() {
  fs.mkdirSync(__dirname, { recursive: true });
  const suiteResults = [];
  for (const suite of SUITES) {
    suiteResults.push(await readSuiteWorkbook(suite));
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'MediTrack QA Automation';
  wb.created = new Date();

  const masterSheet = wb.addWorksheet('Master Dashboard');
  masterSheet.columns = [
    { header: 'Test Suite Key', key: 'key', width: 18 },
    { header: 'Test Suite Name', key: 'name', width: 32 },
    { header: 'Total Tests', key: 'total', width: 15 },
    { header: 'Passed Tests', key: 'passed', width: 15 },
    { header: 'Failed Tests', key: 'failed', width: 15 },
    { header: 'Pass Rate (%)', key: 'passRate', width: 16 },
    { header: 'Execution Duration (ms)', key: 'durationMs', width: 24 },
  ];
  styleHeaderRow(masterSheet.getRow(1));

  let grandTotal = 0;
  let grandPassed = 0;
  let grandFailed = 0;
  let grandDurationMs = 0;

  for (const sr of suiteResults) {
    grandTotal += sr.total;
    grandPassed += sr.passed;
    grandFailed += sr.failed;
    grandDurationMs += sr.executionDurationMs;

    const row = masterSheet.addRow({
      key: sr.key,
      name: sr.sheetName,
      total: sr.total,
      passed: sr.passed,
      failed: sr.failed,
      passRate: sr.passRate,
      durationMs: sr.executionDurationMs,
    });
    row.getCell('passRate').numFmt = '0.00%';
    row.getCell('passed').font = { bold: true, color: { argb: 'FF166534' } };
    row.getCell('failed').font = {
      bold: sr.failed > 0,
      color: { argb: sr.failed > 0 ? 'FFDC2626' : 'FF475569' },
    };
  }

  const totalRow = masterSheet.addRow({
    key: 'total',
    name: 'All 5 MediTrack Test Suites',
    total: grandTotal,
    passed: grandPassed,
    failed: grandFailed,
    passRate: grandTotal > 0 ? grandPassed / grandTotal : 0,
    durationMs: grandDurationMs,
  });
  totalRow.font = { bold: true };
  totalRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  totalRow.getCell('passRate').numFmt = '0.00%';

  for (const sr of suiteResults) {
    const ws = wb.addWorksheet(sr.sheetName);
    ws.columns = [
      { header: 'Test ID', key: 'id', width: 18 },
      { header: 'Category', key: 'category', width: 26 },
      { header: 'Description', key: 'description', width: 72 },
      { header: 'Status', key: 'status', width: 12 },
      { header: 'Duration (ms)', key: 'durationMs', width: 15 },
      { header: 'Timestamp', key: 'timestamp', width: 24 },
    ];
    styleHeaderRow(ws.getRow(1));

    for (const tc of sr.rows) {
      const r = ws.addRow(tc);
      r.getCell('status').font = {
        bold: true,
        color: { argb: tc.status === 'PASS' ? 'FF166534' : 'FFDC2626' },
      };
    }
  }

  await wb.xlsx.writeFile(OUTPUT_PATH);

  console.log(
    `Master Report Generated: ${OUTPUT_PATH} | Total=${grandTotal}, Passed=${grandPassed}, Failed=${grandFailed}, PassRate=${((grandPassed / Math.max(1, grandTotal)) * 100).toFixed(2)}%`
  );
  if (grandFailed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Failed to generate master Excel report:', err);
  process.exit(1);
});
