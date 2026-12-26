import { config, type LLMProviderName } from '../config.js';

export interface LLMRequest {
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
}

export interface LLMResponse {
  text: string;
  provider: LLMProviderName;
  model: string;
}

/**
 * Multi-provider LLM client supporting Gemini, Groq, OpenRouter, and OpenAI-compatible APIs.
 * Never throws or hangs the live feed — callers catch `null` and invoke deterministic grounded fallbacks.
 */
export async function callLLM(req: LLMRequest): Promise<LLMResponse | null> {
  const { provider, apiKey, model, baseUrl } = config.llm;
  if (provider === 'grounded-fallback' || !apiKey) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), req.timeoutMs ?? 6000);

  try {
    if (provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model,
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: 'user', parts: [{ text: req.user }] }],
          generationConfig: {
            maxOutputTokens: req.maxTokens ?? 180,
            temperature: req.temperature ?? 0.2,
            ...(req.jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) return null;
      return { text, provider, model };
    }

    // OpenAI-compatible providers: Groq, OpenRouter, OpenAI
    const isGroqReasoning = provider === 'groq' && /gpt-oss/i.test(model);
    const bodyPayload: Record<string, unknown> = {
      model,
      temperature: req.temperature ?? 0.2,
      ...(isGroqReasoning
        ? {
            max_completion_tokens: Math.max(512, req.maxTokens ?? 180),
            reasoning_effort: 'low',
          }
        : {
            max_tokens: req.maxTokens ?? 180,
          }),
      ...(req.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
    };

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...(provider === 'openrouter' ? { 'HTTP-Referer': 'https://krikbuzz.live', 'X-Title': 'Krikbuzz Live' } : {}),
      },
      signal: controller.signal,
      body: JSON.stringify(bodyPayload),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`[LLM:${provider}] HTTP ${res.status} (${model}): ${errText.slice(0, 200)}`);
      return null;
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      console.warn(`[LLM:${provider}] Empty content returned (${model})`);
      return null;
    }
    return { text, provider, model };
  } catch (err) {
    console.warn(`[LLM:${provider}] Request failed (${model}): ${(err as Error).message}`);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
