import { api } from './api';

afterEach(() => {
  jest.restoreAllMocks();
});

test('uses the local API and includes cookies in requests', async () => {
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
    status: 200,
    ok: true,
    json: async () => ({ status: 'ok' }),
  });

  await api.get('/health');

  expect(fetchMock).toHaveBeenCalledWith(
    'http://localhost:5000/api/health',
    expect.objectContaining({ credentials: 'include' })
  );
});

test('reports a useful message when the API cannot be reached', async () => {
  jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

  await expect(api.post('/auth/login', {})).rejects.toThrow(
    'Could not reach http://localhost:5000/api. Check that the backend is running and that FRONTEND_URL allows this frontend origin.'
  );
});
