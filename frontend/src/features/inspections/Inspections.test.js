import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Inspections from './Inspections';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

jest.mock('../../services/api', () => ({
  api: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
    getBlob: jest.fn(),
    upload: jest.fn(),
  },
}));

jest.mock('../../context/AuthContext', () => ({
  useAuth: jest.fn(),
}));

const emptyPage = { items: [], page: 1, pageSize: 20, total: 0, totalPages: 0 };

beforeEach(() => {
  useAuth.mockReturnValue({ user: { id: 'inspector-id', role: 'Forest Inspector' } });
  api.get.mockImplementation((path) => (
    path.startsWith('/forests')
      ? Promise.resolve({ ...emptyPage, items: [{ _id: 'forest-id', name: 'North Forest' }] })
      : Promise.resolve(emptyPage)
  ));
  api.post.mockResolvedValue({});
});

test('shows selectable severity options and submits the selected value', async () => {
  render(<Inspections />);

  const severity = await screen.findByLabelText('Severity');
  expect(Array.from(severity.options).map((option) => option.textContent)).toEqual([
    'Select severity',
    'Low',
    'Moderate',
    'High',
    'Critical',
  ]);
  fireEvent.change(severity, { target: { value: 'Critical' } });
  fireEvent.change(screen.getByLabelText('Forest'), { target: { value: 'forest-id' } });
  fireEvent.change(screen.getByLabelText('Inspection title'), { target: { value: 'North boundary inspection' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create Inspection' }));

  await waitFor(() => {
    expect(api.post).toHaveBeenCalledWith('/inspections', expect.objectContaining({
      forestId: 'forest-id',
      title: 'North boundary inspection',
      incidentType: 'None',
      severity: 'Critical',
    }));
  });
});
