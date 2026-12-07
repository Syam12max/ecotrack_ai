import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Dashboard from './Dashboard';

jest.mock('../services/api', () => ({
  api: { get: jest.fn() },
}));

jest.mock('../context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

const summary = {
  forests: 12,
  wildlife: 8,
  inspections: 6,
  gisFeatures: 4,
  forestsByStatus: [
    { _id: 'Healthy', count: 12 },
    { _id: 'At Risk', count: 1 },
    { _id: 'Critical', count: 2 },
  ],
  inspectionsByStatus: [
    { _id: 'Scheduled', count: 2 },
    { _id: 'In Progress', count: 3 },
    { _id: 'Completed', count: 1 },
  ],
  incidents: { inspections: 1, wildlife: 2, total: 3 },
  recentActivities: [
    { id: 'forest-1', type: 'Forest', title: 'North Forest', detail: 'Healthy', at: '2026-01-01T00:00:00.000Z' },
    { id: 'inspection-1', type: 'Inspection', title: 'Creek patrol', detail: 'Fire', at: '2026-01-02T00:00:00.000Z' },
  ],
};

function renderDashboard(role = 'Forest Officer') {
  useAuth.mockReturnValue({ user: { name: 'Test Officer', role } });
  api.get.mockResolvedValue(summary);
  return render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Dashboard />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

test('shows supported API metrics and derives pending inspections from active statuses', async () => {
  const { container } = renderDashboard();
  await screen.findByText('North Forest');

  const statCards = Array.from(container.querySelectorAll('.stat-card'));
  const pendingCard = statCards.find((card) => within(card).queryByText('Pending inspections'));
  expect(pendingCard).toBeInTheDocument();
  expect(within(pendingCard).getByText('5')).toBeInTheDocument();
  expect(screen.getByText('Forest status')).toBeInTheDocument();
  expect(screen.getByText('Inspection status')).toBeInTheDocument();
  expect(screen.getByText('Wildlife activity')).toBeInTheDocument();
  expect(screen.getByText('Records with conflicts/incidents')).toBeInTheDocument();
  expect(screen.getByText('North Forest')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Important alerts' })).toBeInTheDocument();
  expect(screen.getByText('Critical forests')).toBeInTheDocument();
  expect(screen.getByText('Forests at risk')).toBeInTheDocument();
  expect(screen.getByText('Recorded incidents')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Recent forest records' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Recent inspection reports' })).toBeInTheDocument();
  expect(screen.getByText('Creek patrol')).toBeInTheDocument();
});

test('respects dashboard data visibility for a Forest Inspector', async () => {
  renderDashboard('Forest Inspector');
  await waitFor(() => expect(screen.getByText('Forest status')).toBeInTheDocument());

  expect(screen.queryByText('Wildlife activity')).not.toBeInTheDocument();
  expect(screen.getByText('Pending inspections')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /GIS map/i })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /wildlife records/i })).not.toBeInTheDocument();
});
