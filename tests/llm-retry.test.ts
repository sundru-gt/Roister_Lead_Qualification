import { afterEach, describe, expect, it, vi } from "vitest";
import { getLlmAdapter, setLlmAdapterForTesting } from "@/lib/llm/client";

describe("Gemini LLM strict JSON validation and targeted retries", () => {
  const originalFetch = globalThis.fetch;
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalProvider = process.env.LLM_PROVIDER;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
    if (originalProvider === undefined) {
      delete process.env.LLM_PROVIDER;
    } else {
      process.env.LLM_PROVIDER = originalProvider;
    }
    setLlmAdapterForTesting(null);
    vi.restoreAllMocks();
  });

  it("calls Gemini generateContent and retries only on malformed or missing items", async () => {
    setLlmAdapterForTesting(null);
    process.env.GEMINI_API_KEY = "test-gemini-key";
    delete process.env.LLM_PROVIDER;

    const urls: string[] = [];
    const bodies: string[] = [];
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async (url, init) => {
        urls.push(String(url));
        bodies.push(String((init as RequestInit).body));
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "not valid json" }] } }],
          }),
          { status: 200 }
        );
      })
      .mockImplementationOnce(async (url, init) => {
        urls.push(String(url));
        bodies.push(String((init as RequestInit).body));
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        results: [{ id: "0", result: "fit" }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      })
      .mockImplementationOnce(async (url, init) => {
        urls.push(String(url));
        bodies.push(String((init as RequestInit).body));
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        results: [{ id: "1", result: "no_fit" }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        );
      });

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const results = await getLlmAdapter().classifyCompanies(
      "Evaluate software fit",
      "Target B2B SaaS",
      [
        {
          id: "a.com",
          name: "A Co",
          domain: "a.com",
          industry: "Software",
          employeeCount: "100",
          location: "US",
          description: "SaaS",
        },
        {
          id: "b.com",
          name: "B Co",
          domain: "b.com",
          industry: "Construction",
          employeeCount: "100",
          location: "US",
          description: "Building",
        },
      ],
      "gemini-3.1-flash-lite"
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(urls[0]).toContain("generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
    expect(bodies[2]).toContain("b.com");
    expect(bodies[2]).not.toContain("a.com");
    expect(results.get("a.com")).toBe("fit");
    expect(results.get("b.com")).toBe("no_fit");
  });

  it("retries conflicting duplicate IDs returned in the same LLM response", async () => {
    setLlmAdapterForTesting(null);
    process.env.GEMINI_API_KEY = "test-gemini-key";
    delete process.env.LLM_PROVIDER;

    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        results: [
                          { id: "0", result: "fit" },
                          { id: "0", result: "no_fit" },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        )
      )
      .mockImplementationOnce(async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        results: [{ id: "0", result: "fit" }],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 }
        )
      );

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const results = await getLlmAdapter().classifyCompanies(
      "Evaluate software fit",
      "Target B2B SaaS",
      [
        {
          id: "a.com",
          name: "A Co",
          domain: "a.com",
          industry: "Software",
          employeeCount: "100",
          location: "US",
          description: "SaaS",
        },
      ],
      "gemini-3.1-flash-lite"
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results.get("a.com")).toBe("fit");
  });
});
