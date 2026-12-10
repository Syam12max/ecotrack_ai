const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const WildlifeRecord = require('../models/WildlifeRecord');
const { validateReportInput, requireSeverityForReport } = require('../utils/wildlifeReports');

test('sighting and population reports accept an unspecified severity', () => {
  for (const reportType of ['Sighting', 'Population']) {
    const input = validateReportInput({ reportType, description: 'Observed in the northern range.', severity: '' });
    assert.equal(input.severity, undefined);
    assert.doesNotThrow(() => requireSeverityForReport(input.reportType, input.severity));
  }
});

test('conflict and incident reports require a valid severity', () => {
  for (const reportType of ['Conflict', 'Incident']) {
    assert.throws(() => requireSeverityForReport(reportType, undefined), { statusCode: 400 });
    assert.doesNotThrow(() => requireSeverityForReport(reportType, 'High'));
  }
});

test('report validation rejects unsupported types and severity values', () => {
  assert.throws(
    () => validateReportInput({ reportType: 'Tracking', description: 'Observed.' }),
    { statusCode: 400 }
  );
  assert.throws(
    () => validateReportInput({ reportType: 'Sighting', description: 'Observed.', severity: 'Urgent' }),
    { statusCode: 400 }
  );
});

test('all supported report types validate as embedded reports on their wildlife record', async () => {
  const record = new WildlifeRecord({
    speciesName: 'Tiger',
    forestId: new mongoose.Types.ObjectId(),
    reports: ['Sighting', 'Population', 'Conflict', 'Incident'].map((reportType) => ({
      reportType,
      severity: ['Conflict', 'Incident'].includes(reportType) ? 'High' : undefined,
      description: `${reportType} report`,
    })),
  });

  await record.validate();
  assert.deepEqual(record.reports.map((report) => report.reportType), ['Sighting', 'Population', 'Conflict', 'Incident']);
  assert.ok(record.reports.every((report) => report._id));
});
