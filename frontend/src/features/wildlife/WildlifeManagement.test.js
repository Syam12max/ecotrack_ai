import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom';
import WildlifeManagement from './WildlifeManagement';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';

jest.mock('../../context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../../services/api', () => ({
  api: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

const recordId = '6b14069969a59eab5c8c27ef';
const reportId = '6b140b7229b0161372462f2d';
const wildlifeRecord = {
  _id: recordId,
  speciesName: 'tiger',
  scientificName: 'Panthera tigris',
  conservationStatus: 'Endangered (EN)',
  reports: [{
    _id: reportId,
    reportType: 'Sighting',
    description: 'Sighting recorded',
    reportedAt: '2026-12-06T08:00:00.000Z',
    coordinates: { longitude: 82.3518, latitude: 17.8707 },
  }],
};
const otherWildlifeRecords = [
  { _id: '6b14069969a59eab5c8c27f0', speciesName: 'leopard', conservationStatus: 'Vulnerable', reports: [] },
  { _id: '6b14069969a59eab5c8c27f1', speciesName: 'elephant', reports: [] },
];

function renderWildlifeRoute(entry = `/wildlife?recordId=${recordId}&reportId=${reportId}`) {
  return render(
    <MemoryRouter initialEntries={[entry]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/wildlife" element={<WildlifeManagement />} />
      </Routes>
    </MemoryRouter>
  );
}

function NavigateToTigerReport() {
  const [, setSearchParams] = useSearchParams();
  return <button type="button" onClick={() => setSearchParams({ recordId, reportId })}>Open tiger report</button>;
}

beforeEach(() => {
  useAuth.mockReturnValue({ user: { id: 'forest-officer', role: 'Forest Officer' } });
  api.get.mockImplementation((path) => {
    if (path.startsWith('/wildlife?')) {
      const params = new URLSearchParams(path.split('?')[1]);
      const allRecords = [otherWildlifeRecords[0], wildlifeRecord, otherWildlifeRecords[1]];
      const status = params.get('conservationStatus');
      const requestedId = params.get('recordId');
      const items = allRecords
        .filter((record) => !requestedId || record._id === requestedId)
        .filter((record) => !status || record.conservationStatus === status);
      return Promise.resolve({
        items,
        page: 1,
        pageSize: 20,
        total: items.length,
        totalPages: 1,
      });
    }
    if (path === '/wildlife/conservation-statuses') return Promise.resolve({ items: ['Endangered (EN)', 'Vulnerable'] });
    if (path.startsWith('/forests?')) return Promise.resolve({ items: [] });
    return Promise.reject(new Error(`Unexpected API request: ${path}`));
  });
});

afterEach(() => {
  jest.clearAllMocks();
});

test('record and report query parameters display only the exact Wildlife source read-only', async () => {
  const { container } = renderWildlifeRoute();

  await screen.findByText('tiger: sightings, population, conflicts and incidents');
  expect(api.get.mock.calls.some(([path]) => path.startsWith('/wildlife?') && path.includes(`recordId=${recordId}`))).toBe(true);
  const rows = within(screen.getByRole('table')).getAllByRole('row');
  expect(rows).toHaveLength(2);
  expect(screen.getByText('tiger')).toBeInTheDocument();
  expect(screen.queryByText('leopard')).not.toBeInTheDocument();
  expect(screen.queryByText('elephant')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Pagination')).not.toBeInTheDocument();
  expect(screen.getByText('Sighting recorded')).toBeInTheDocument();

  const reportCard = container.querySelector(`#wildlife-report-${reportId}`);
  expect(reportCard).toHaveClass('report-card-selected');
  expect(within(reportCard).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  expect(within(reportCard).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Report type')).not.toBeInTheDocument();
});

test('Back to All Wildlife Records removes source parameters and restores the normal list', async () => {
  renderWildlifeRoute(`/wildlife?recordId=${recordId}&reportId=${reportId}`);

  await screen.findByText('tiger: sightings, population, conflicts and incidents');
  fireEvent.click(screen.getByRole('button', { name: 'Back to All Wildlife Records' }));

  await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4));
  expect(screen.getByText('leopard')).toBeInTheDocument();
  expect(screen.getByText('elephant')).toBeInTheDocument();
  expect(screen.getByLabelText('Pagination')).toBeInTheDocument();
  expect(api.get.mock.calls.some(([path]) => path.startsWith('/wildlife?') && !path.includes('recordId=') && !path.includes('reportId='))).toBe(true);
});

test('normal Wildlife Management mode continues to show all records and pagination', async () => {
  renderWildlifeRoute('/wildlife');

  await screen.findByText('tiger');

  expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4);
  expect(screen.getByText('leopard')).toBeInTheDocument();
  expect(screen.getByText('elephant')).toBeInTheDocument();
  expect(screen.getByLabelText('Pagination')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Back to All Wildlife Records' })).not.toBeInTheDocument();
});

test('conservation status options use stored values and filter records, with All statuses clearing the filter', async () => {
  renderWildlifeRoute('/wildlife');

  await screen.findByText('tiger');
  const statusFilter = screen.getByLabelText('Conservation status');
  expect(statusFilter.tagName).toBe('SELECT');
  expect(within(statusFilter).getByRole('option', { name: 'All statuses' })).toHaveValue('');
  expect(within(statusFilter).getByRole('option', { name: 'Endangered' })).toHaveValue('Endangered');
  expect(within(statusFilter).getByRole('option', { name: 'Endangered (EN)' })).toHaveValue('Endangered (EN)');
  expect(within(statusFilter).getByRole('option', { name: 'Vulnerable' })).toHaveValue('Vulnerable');

  fireEvent.change(statusFilter, { target: { value: 'Endangered (EN)' } });
  await waitFor(() => expect(api.get.mock.calls.some(([path]) => (
    path.startsWith('/wildlife?') && new URLSearchParams(path.split('?')[1]).get('conservationStatus') === 'Endangered (EN)'
  ))).toBe(true));
  expect(await screen.findByText('tiger')).toBeInTheDocument();
  expect(screen.queryByText('leopard')).not.toBeInTheDocument();
  expect(screen.queryByText('elephant')).not.toBeInTheDocument();

  fireEvent.change(statusFilter, { target: { value: '' } });
  expect(await screen.findByText('leopard')).toBeInTheDocument();
  expect(screen.getByText('elephant')).toBeInTheDocument();
  expect(api.get.mock.calls.some(([path]) => (
    path.startsWith('/wildlife?') && !new URLSearchParams(path.split('?')[1]).has('conservationStatus')
  ))).toBe(true);
});

test('a missing report reference keeps the parent record open and explains the missing report', async () => {
  const missingReportRoute = `/wildlife?recordId=${recordId}&reportId=6b140b7229b0161372462f99`;
  api.get.mockImplementation((path) => {
    if (path.startsWith('/wildlife?')) return Promise.resolve({ items: [wildlifeRecord], page: 1, pageSize: 20, total: 1, totalPages: 1 });
    if (path === '/wildlife/conservation-statuses') return Promise.resolve({ items: ['Endangered (EN)', 'Vulnerable'] });
    if (path.startsWith('/forests?')) return Promise.resolve({ items: [] });
    return Promise.reject(new Error(`Unexpected API request: ${path}`));
  });

  renderWildlifeRoute(missingReportRoute);

  expect(await screen.findByRole('alert')).toHaveTextContent('The requested Wildlife report is no longer available on this record.');
  expect(screen.getByText('tiger: sightings, population, conflicts and incidents')).toBeInTheDocument();
});

test('selected-record loading ignores an active conservation status filter', async () => {
  render(
    <MemoryRouter initialEntries={['/wildlife']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route path="/wildlife" element={<><WildlifeManagement /><NavigateToTigerReport /></>} />
      </Routes>
    </MemoryRouter>
  );

  await screen.findByText('tiger');
  fireEvent.change(screen.getByLabelText('Conservation status'), { target: { value: 'Vulnerable' } });
  await screen.findByText('leopard');
  expect(screen.queryByText('tiger')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Open tiger report' }));

  await screen.findByText('tiger: sightings, population, conflicts and incidents');
  expect(screen.getByText('Sighting recorded')).toBeInTheDocument();
  expect(screen.queryByText('leopard')).not.toBeInTheDocument();
  const selectedRequest = api.get.mock.calls
    .map(([path]) => path)
    .filter((path) => path.startsWith('/wildlife?'))
    .map((path) => new URLSearchParams(path.split('?')[1]))
    .find((params) => params.get('recordId') === recordId);
  expect(selectedRequest).toBeDefined();
  expect(selectedRequest.has('conservationStatus')).toBe(false);
  expect(selectedRequest.has('q')).toBe(false);
});

test('an invalid record ID shows a clear message and can return to all records', async () => {
  renderWildlifeRoute('/wildlife?recordId=not-an-object-id');

  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The requested Wildlife record is unavailable.'));
  expect(screen.queryByText('tiger')).not.toBeInTheDocument();
  expect(screen.queryByText('leopard')).not.toBeInTheDocument();
  expect(screen.queryByText('elephant')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Back to All Wildlife Records' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Back to All Wildlife Records' }));
  await waitFor(() => expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4));
});
