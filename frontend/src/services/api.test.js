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
