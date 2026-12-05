// Copied from pi-fluid's testkit/mock-provider.ts (MIT), unchanged: the mock provider, pointed at MOCK_PORT.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
export default function (pi: ExtensionAPI) {
  pi.registerProvider("mock", {
    name: "Mock",
    baseUrl: `http://127.0.0.1:${process.env.MOCK_PORT ?? 18765}/v1`,
    apiKey: "mock-key",
    api: "openai-completions",
    models: [
      {
        type: "chat",
        id: "burst",
        name: "Burst",
        reasoning: true,
        input: ["text"],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 128000,
        maxTokens: 8192,
      },
    ],
  });
}
