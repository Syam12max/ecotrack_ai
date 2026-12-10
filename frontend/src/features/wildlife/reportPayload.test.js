import { toReportPayload } from './reportPayload';

const basicReport = {
  reportType: 'Sighting',
  reportedAt: '',
  populationCount: '',
  severity: '',
  description: 'Tiger seen near the trail.',
  latitude: '',
  longitude: '',
  resolved: false,
};

test.each(['Sighting', 'Population'])('%s report omits an unspecified optional severity', (reportType) => {
  const payload = toReportPayload({ ...basicReport, reportType });

  expect(payload).toMatchObject({ reportType, description: basicReport.description, resolved: false });
  expect(payload).not.toHaveProperty('severity');
  expect(payload).not.toHaveProperty('coordinates');
});

test.each(['Conflict', 'Incident'])('%s report preserves its required severity', (reportType) => {
  const payload = toReportPayload({ ...basicReport, reportType, severity: 'High' });

  expect(payload.severity).toBe('High');
});

test('report coordinates must be supplied as a pair', () => {
  expect(() => toReportPayload({ ...basicReport, latitude: '35.2' })).toThrow(/both latitude and longitude/i);
});
