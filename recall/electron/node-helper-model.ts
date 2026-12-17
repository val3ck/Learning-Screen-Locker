import { kyivDayKey } from '../src/core/calendar';
import type { NodeHelperSettings } from '../src/core/node-helper';
import { parseModelJson } from '../src/core/study-assist';
import type { Store } from './store';

interface TextChainClient {
  config(): { keys: Record<string, string>; models: Record<string, string>; order: string[]; automaticFallback?: boolean };
  chain(
    work: (provider: string, cfg: any) => Promise<{ value: Record<string, unknown>; model: string }>,
    ids: string[] | undefined,
    kind: string,
    cfg?: any,
  ): Promise<{ value: Record<string, unknown>; model: string }>;
  generate(provider: string, prompt: { system: string; user: string; maxOutputTokens: number; signal?: AbortSignal }, cfg: any): Promise<unknown>;
}

const USAGE_FILE = 'modules/nodejs/helper-usage.json';

export class NodeHelperModel {
  private writes = Promise.resolve(true);

  constructor(
    private store: Store,
    private credentials: () => Record<string, string>,
    private aiClient?: TextChainClient,
  ) {}

  private adjustUsage(delta: 1 | -1, limit: number) {
    const pending = this.writes.catch(() => false).then(async () => {
      const day = kyivDayKey(new Date());
      const usage = await this.store.read(USAGE_FILE, { day, count: 0 }, item => {
        const entry = item as { day?: unknown; count?: unknown };
        return typeof entry?.day === 'string' && Number.isInteger(entry.count) && Number(entry.count) >= 0;
      });
      const current = usage.day === day ? usage.count : 0;
      if (delta > 0 && current >= limit) return false;
      await this.store.write(USAGE_FILE, { day, count: Math.max(0, current + delta) });
      return true;
    });
    this.writes = pending;
    return pending;
  }

  async request(
    settings: NodeHelperSettings,
    stage: 'quick' | 'senior',
    system: string,
    data: unknown,
    signal: AbortSignal,
    image?: string,
    tokens = 550,
  ): Promise<{ model: string; value: Record<string, unknown> } | undefined> {
    if (signal.aborted) return;
    const text = JSON.stringify(data);
    const openrouterKey = this.credentials().openrouter;
    if (!openrouterKey) return image ? undefined : this.requestTextFallback(settings, system, text, signal, tokens);
    const model = stage === 'senior' ? settings.senior : 'openrouter/free';
    const allowedFree = model === 'openrouter/free' || model.endsWith(':free');
    if (!allowedFree && !settings.paid) return image ? undefined : this.requestTextFallback(settings, system, text, signal, tokens);
    if (!await this.adjustUsage(1, settings.limit) || signal.aborted) return;

    let succeeded = false;
    let result: { model: string; value: Record<string, unknown> } | undefined;
    try {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(18_000)]),
        headers: { Authorization: 'Bearer ' + openrouterKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          provider: {
            ...(allowedFree ? { max_price: { prompt: 0, completion: 0, image: 0, request: 0 } } : {}),
          },
          ...(stage === 'senior' && settings.effort !== 'auto' ? { reasoning: { effort: settings.effort } } : {}),
          max_tokens: tokens,
          ...(!image ? { response_format: { type: 'json_object' } } : {}),
          messages: [
            { role: 'system', content: system + ' Return strictly valid JSON object only, without markdown code fences.' },
            {
              role: 'user',
              content: image ? [{ type: 'text', text }, { type: 'image_url', image_url: { url: image } }] : text,
            },
          ],
        }),
      });
      if (response.ok) {
        const envelope = await response.json();
        const content = envelope.choices?.[0]?.message?.content;
        const parsed = typeof content === 'string' && content.length <= 30_000 && !signal.aborted
          ? parseModelJson(content) : undefined;
        if (parsed) {
          succeeded = true;
          const reported = typeof envelope.model === 'string' ? envelope.model.slice(0, 140) : model;
          result = { model: reported, value: parsed };
        }
      }
    } catch {
      // A failed OpenRouter response falls through to the shared text provider chain.
    } finally {
      if (!succeeded) await this.adjustUsage(-1, settings.limit).catch(() => {});
    }
    if (result || image) return result;
    return this.requestTextFallback(settings, system, text, signal, tokens);
  }

  private async requestTextFallback(
    settings: NodeHelperSettings,
    system: string,
    text: string,
    signal: AbortSignal,
    tokens: number,
  ) {
    if (!this.aiClient || signal.aborted || !await this.adjustUsage(1, settings.limit)) return;
    try {
      const cfg = this.aiClient.config();
      const result = await this.aiClient.chain(async (provider, routeCfg) => {
        const raw = await this.aiClient!.generate(provider, { system, user: text, maxOutputTokens: tokens, signal }, routeCfg);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid JSON response');
        return { value: raw as Record<string, unknown>, model: routeCfg.models?.[provider] || provider };
      }, cfg.order, 'assist-text', cfg);
      return signal.aborted ? undefined : result;
    } catch {
      await this.adjustUsage(-1, settings.limit).catch(() => {});
      return;
    }
  }
}
