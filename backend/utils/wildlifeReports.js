const { badRequest } = require('./listQuery');
const { parseNumber, requireText } = require('./request');
const { validateCoordinates } = require('./geo');

const reportTypes = ['Sighting', 'Population', 'Conflict', 'Incident'];
const severityLevels = ['Low', 'Moderate', 'High', 'Critical'];

function validateReportInput(input, partial = false) {
  if (!partial || input.reportType !== undefined) {
    if (!reportTypes.includes(input.reportType)) throw badRequest('reportType is invalid');
  }
  if (!partial || input.description !== undefined) input.description = requireText(input.description, 'description');
  if (input.severity === '' || input.severity === null) input.severity = undefined;
  if (input.severity !== undefined && !severityLevels.includes(input.severity)) throw badRequest('severity is invalid');
  if (input.coordinates !== undefined) validateCoordinates(input.coordinates);
  if (input.populationCount !== undefined) {
    input.populationCount = parseNumber(input.populationCount, 'populationCount', { integer: true, minimum: 0 });
  }
  if (input.reportedAt === '') input.reportedAt = undefined;
  if (input.reportedAt !== undefined && Number.isNaN(Date.parse(input.reportedAt))) {
    throw badRequest('reportedAt must be a valid date');
  }
  if (input.resolved !== undefined && typeof input.resolved !== 'boolean') throw badRequest('resolved must be a boolean');
  return input;
}

function requireSeverityForReport(reportType, severity) {
  if (['Conflict', 'Incident'].includes(reportType) && !severity) {
    throw badRequest('severity is required for conflict and incident reports');
  }
}

module.exports = { validateReportInput, requireSeverityForReport };
