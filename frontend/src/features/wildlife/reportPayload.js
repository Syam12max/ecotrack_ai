export function toReportPayload(reportForm) {
  const payload = {
    ...reportForm,
    reportedAt: reportForm.reportedAt ? new Date(reportForm.reportedAt).toISOString() : undefined,
    populationCount: reportForm.populationCount === '' ? undefined : Number(reportForm.populationCount),
  };
  if (!reportForm.severity) delete payload.severity;
  delete payload.latitude;
  delete payload.longitude;

  const hasLatitude = reportForm.latitude !== '';
  const hasLongitude = reportForm.longitude !== '';
  if (hasLatitude !== hasLongitude) {
    throw new Error('Enter both latitude and longitude, or leave both blank.');
  }
  if (hasLatitude) {
    payload.coordinates = {
      latitude: Number(reportForm.latitude),
      longitude: Number(reportForm.longitude),
    };
  }
  return payload;
}
