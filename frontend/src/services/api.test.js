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
import api from "./api";
import { analyzeImage } from "./aiService";

test("AI multipart requests bypass the instance JSON content-type default", async () => {
  const originalAdapter = api.defaults.adapter;
  const requests = [];
  api.defaults.adapter = async config => {
    requests.push(config);
    return {
      data: { success: true },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
      request: {}
    };
  };

  try {
    await api.post("/json-test", { ok: true });
    await analyzeImage(new File(["image bytes"], "forest.jpg", { type: "image/jpeg" }));

    expect(requests[0].headers.getContentType()).toMatch(/application\/json/);
    expect(requests[1].headers.getContentType()).toBeNull();
    expect(requests[1].data).toBeInstanceOf(FormData);
  } finally {
    api.defaults.adapter = originalAdapter;
  }
});
