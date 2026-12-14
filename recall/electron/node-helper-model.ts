import { kyivDayKey } from '../src/core/calendar';
import type { NodeHelperSettings } from '../src/core/node-helper';
import type { Store } from './store';

export class NodeHelperModel {
  private writes = Promise.resolve(true);

  constructor(private store: Store, private credentials: () => Record<string, string>) {}

  private reserve(limit: number) {
    const pending = this.writes.catch(() => false).then(async () => {
      const file = 'modules/nodejs/helper-usage.json';
      const day = kyivDayKey(new Date());
      const usage = await this.store.read(file, { day, count: 0 }, item => {
        const entry = item as {day?: unknown; count?: unknown};
        return typeof entry?.day === 'string' && Number.isInteger(entry.count) && Number(entry.count) >= 0;
      });
      const count = usage.day === day ? usage.count : 0;
      if (count >= limit) return false;
      await this.store.write(file, { day, count: count + 1 });
      return true;
    });
    this.writes = pending;
    return pending;
  }

  async request(settings: NodeHelperSettings, stage: 'quick' | 'senior', system: string, data: unknown,
    signal: AbortSignal, image?: string, tokens = 550) {
    const key = this.credentials().openrouter;
    if (!key || signal.aborted) return;
    const model = stage === 'senior' ? settings.senior : 'openrouter/free';
    const allowedFree = model === 'openrouter/free' || model.endsWith(':free');
    if (!allowedFree && !settings.paid) return;
    if (!await this.reserve(settings.limit) || signal.aborted) return;
    const text = JSON.stringify(data);
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method:'POST', redirect:'error',
      signal:AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      headers:{Authorization:'Bearer '+key, 'Content-Type':'application/json'},
      body:JSON.stringify({
        model, provider:{
          require_parameters:true,
          ...(allowedFree && {max_price:{prompt:0,completion:0,image:0,request:0}}),
        },
        ...(stage === 'senior' && settings.effort !== 'auto' ? {reasoning:{effort:settings.effort}} : {}),
        max_tokens:tokens, response_format:{type:'json_object'},
        messages:[{role:'system',content:system},{role:'user',content:image?
          [{type:'text',text},{type:'image_url',image_url:{url:image}}]:text}],
      }),
    });
    if (!response.ok) return;
    const envelope = await response.json();
    const content = envelope.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.length > 30_000 || signal.aborted) return;
    const reported = typeof envelope.model === 'string' ? envelope.model.slice(0,140) : model;
    return {model:reported, value:JSON.parse(content) as Record<string, unknown>};
  }
}
