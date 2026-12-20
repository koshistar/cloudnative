import { Logger } from "@nestjs/common";
import { llmCallDuration } from "@lab/common";

export interface LlmResult {
  content: string;
  model: string;
  source: "llm" | "template";
}

const logger = new Logger("LlmClient");

/**
 * 调用 OpenAI 兼容 Chat Completions 接口生成日报正文。
 * 未配置 Key、超时或返回异常时由调用方降级为模板生成，保证接口永远可用。
 */
export async function callLlm(system: string, user: string): Promise<LlmResult | null> {
  const baseUrl = process.env.LLM_BASE_URL;
  const apiKey = process.env.LLM_API_KEY;
  const model = process.env.LLM_MODEL ?? "deepseek-chat";
  if (!baseUrl || !apiKey) {
    logger.log("未配置 LLM_BASE_URL/LLM_API_KEY，跳过模型调用");
    return null;
  }
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Number(process.env.LLM_TIMEOUT_MS ?? 20000));
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 900,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      llmCallDuration.observe({ model, result: `http-${res.status}` }, (Date.now() - started) / 1000);
      logger.warn(`模型返回非 2xx: ${res.status}`);
      return null;
    }
    const body: any = await res.json();
    const content = body?.choices?.[0]?.message?.content?.trim();
    llmCallDuration.observe({ model, result: "ok" }, (Date.now() - started) / 1000);
    if (!content) return null;
    return { content, model, source: "llm" };
  } catch (e: any) {
    llmCallDuration.observe({ model, result: "error" }, (Date.now() - started) / 1000);
    logger.warn(`模型调用失败: ${e?.message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
