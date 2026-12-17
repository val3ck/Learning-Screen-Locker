export const assistTiming = { grace: 35_000, frame: 25_000, idle: 300_000, repeat: 600_000, cooldown: 300_000 } as const;

export type AssistCaptureMode = 'recall-window' | 'selected-screen' | 'none';

export interface AssistFeatureFlags {
  hints: boolean;
  reminders: boolean;
  autoPause: boolean;
  highlights: boolean;
  mcp: boolean;
  fairnessAudit: boolean;
  versioning: boolean;
}

export const defaultAssistFeatures: AssistFeatureFlags = {
  hints: true,
  reminders: true,
  autoPause: true,
  highlights: true,
  mcp: true,
  fairnessAudit: true,
  versioning: true,
};

export interface AssistSettings {
  enabled: boolean;
  sound: boolean;
  captureMode?: AssistCaptureMode;
  nodeCaptureMode?: AssistCaptureMode;
  features?: Partial<AssistFeatureFlags>;
  versions?: number;
  node?: import('./node-helper').NodeHelperSettings;
}

export interface ExerciseAttemptSummary {
  at: string;
  status: string;
  summary: string;
  problem?: string;
}

export interface ExerciseContext {
  course: string;
  lessonId: string;
  lessonTitle?: string;
  taskId: string;
  scope: string;
  prompt: string;
  answer: string;
  previousAttempts: ExerciseAttemptSummary[];
  checkResult?: {
    passed: boolean;
    summary: string;
    problem?: string;
    line?: number;
    offset?: number;
  };
  updatedAt?: string;
}

export interface AssistEvidence {
  scope: string;
  revision: string;
  problem: string;
  course: string;
  task: string;
  detail: string;
  hint: string;
  excerpt?: string;
  exercise?: ExerciseContext;
  target?: AssistTarget;
}

export interface AssistTarget {
  key?: string;
  quote?: string;
  offset?: number;
  line?: number;
  selector?: string;
  label?: string;
  rect?: { x: number; y: number; width: number; height: number };
  confidence?: number;
}

export interface AssistMessage {
  course: string;
  text: string;
  model?: string;
  reminder?: boolean;
  sound: boolean;
  preview?: boolean;
  countdown?: boolean;
  clarify?: boolean;
  target?: AssistTarget;
  hasAction?: boolean;
}

export function assistTargetSelector(target: AssistTarget): string | undefined {
  const selector = target.selector;
  if (typeof selector === 'string' && (
    /^#[\w-]{1,100}$/.test(selector) ||
    /^\.[\w-]{1,100}$/.test(selector) ||
    /^\[data-ai-target="[\w:-]{1,100}"\]$/.test(selector) ||
    /^\[data-review-line="\d{1,6}"\]$/.test(selector)
  )) return selector;
  if (typeof target.key === 'string' && /^[\w:-]{1,100}$/.test(target.key)) {
    return `[data-ai-target="${target.key}"],[data-en-answer="${target.key}"]`;
  }
  if (target.line !== undefined || target.offset !== undefined) {
    const editor = '[data-ai-target="answer"],[data-ai-target="editor"],textarea,[contenteditable="true"],.monaco-editor';
    return Number.isInteger(target.line) && target.line! > 0 && target.line! <= 100_000
      ? `[data-review-line="${target.line}"],${editor}` : editor;
  }
  return undefined;
}

export function assistLineRange(text: string, line: number): { start: number; end: number } | undefined {
  if (!Number.isInteger(line) || line < 1 || line > 100_000) return;
  let start = 0;
  for (let current = 1; current < line; current++) {
    const next = text.indexOf('\n', start);
    if (next < 0) return;
    start = next + 1;
  }
  const newline = text.indexOf('\n', start);
  return { start, end: newline < 0 ? text.length : newline };
}

export function assistOpenActionVisible(message: Pick<AssistMessage, 'preview' | 'target' | 'reminder' | 'hasAction'>): boolean {
  return !message.preview && (!!message.target || !!message.reminder || message.hasAction === true);
}

export function isAvailableCaptureChoice(id: unknown, chosenId?: string): boolean {
  return id === null || id === '' || id === 'lesson' || typeof id === 'string' && id === chosenId;
}

export function captureModeForChoice(id: unknown): AssistCaptureMode {
  return id === null || id === '' ? 'none' : id === 'lesson' ? 'recall-window' : 'selected-screen';
}

export function restoreAssistCaptureMode(mode: AssistCaptureMode): AssistCaptureMode {
  return mode === 'selected-screen' ? 'recall-window' : mode;
}

export function normalizeAssistSettings(value: unknown): {
  enabled: boolean;
  sound: boolean;
  captureMode: AssistCaptureMode;
  nodeCaptureMode: AssistCaptureMode;
  versions: number;
  features: AssistFeatureFlags;
  node?: import('./node-helper').NodeHelperSettings;
} {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const rawFeatures = input.features && typeof input.features === 'object' ? input.features as Record<string, unknown> : {};
  const captureMode: AssistCaptureMode =
    input.captureMode === 'selected-screen' || input.captureMode === 'none' || input.captureMode === 'recall-window'
      ? input.captureMode
      : 'recall-window';
  const nodeCaptureMode: AssistCaptureMode =
    input.nodeCaptureMode === 'selected-screen' || input.nodeCaptureMode === 'none' || input.nodeCaptureMode === 'recall-window'
      ? input.nodeCaptureMode
      : 'recall-window';
  const versions = typeof input.versions === 'number' && Number.isInteger(input.versions) && input.versions >= 1 && input.versions <= 20
    ? input.versions
    : 5;
  return {
    enabled: input.enabled !== false,
    sound: input.sound !== false,
    captureMode,
    nodeCaptureMode,
    versions,
    features: {
      hints: rawFeatures.hints !== false,
      reminders: rawFeatures.reminders !== false,
      autoPause: rawFeatures.autoPause !== false,
      highlights: rawFeatures.highlights !== false,
      mcp: rawFeatures.mcp !== false,
      fairnessAudit: rawFeatures.fairnessAudit !== false,
      versioning: rawFeatures.versioning !== false,
    },
    ...(input.node !== undefined ? { node: input.node as import('./node-helper').NodeHelperSettings } : {}),
  };
}

export function parseModelJson(raw: unknown): Record<string, unknown> | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const tryParse = (text: string) => {
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : undefined;
    } catch {
      return undefined;
    }
  };
  const direct = tryParse(trimmed);
  if (direct) return direct;
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) return tryParse(trimmed.slice(start, end + 1));
  return undefined;
}

/** Mean absolute RGB difference in [0, 1] for two BGRA bitmaps of equal dimensions. */
export function bitmapDiffRatio(a: Uint8Array | undefined, b: Uint8Array): number {
  if (!a || a.length !== b.length || b.length < 4) return 1;
  let total = 0;
  let pixels = 0;
  for (let i = 0; i + 2 < b.length; i += 4) {
    total += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    pixels++;
  }
  return pixels ? total / (pixels * 3 * 255) : 1;
}

export function idleReminderText(
  mode: AssistCaptureMode,
  course: string,
  lessonTitle?: string,
  visibleActivity?: string,
): string {
  const topic = lessonTitle ? ` («${lessonTitle.slice(0, 60)}»)` : '';
  if (mode !== 'selected-screen') {
    return `5 хвилин без активності в ${course}${topic}. Через 30 секунд поставлю таймер на паузу, прогрес збережеться.`;
  }
  if (visibleActivity) {
    return `Бачу, що відволікся (${visibleActivity.slice(0, 75)}). ${course}${topic} терпляче чекає — через 30 с поставлю паузу, щоб не спалити таймер.`;
  }
  return `Трохи загубився по дорозі? ${course}${topic} ще відкритий — через 30 с ставлю паузу, щоб зберегти твій час.`;
}

export class StuckDetector {
  private readonly errors = new Map<string, { problem: string; count: number; firstAt: number; lastAt: number }>();
  private readonly cooldowns = new Map<string, number>();
  private readonly checkEvents = new Map<string, true>();
  private readonly visuals = new Map<string, {
    bitmap?: Uint8Array;
    stagnantSince: number;
    lastCheckedAt?: number;
    lastAttemptRevision: string;
  }>();

  recordCheck(scope: string, passed: boolean, problem: string | undefined, now: number, eventId?: string) {
    const eventKey = eventId ? `${scope}:${eventId}` : undefined;
    if (eventKey && this.checkEvents.has(eventKey)) {
      const count = this.repeatedFailureCount(scope);
      return { repeated: count >= 2, count };
    }
    if (eventKey) {
      this.checkEvents.set(eventKey, true);
      if (this.checkEvents.size > 256) this.checkEvents.delete(this.checkEvents.keys().next().value!);
    }
    if (passed || !problem) {
      this.errors.delete(scope);
      return { repeated: false, count: 0 };
    }
    const prev = this.errors.get(scope);
    if (prev && prev.problem === problem) {
      prev.count++;
      prev.lastAt = now;
      return { repeated: prev.count >= 2, count: prev.count };
    }
    this.errors.set(scope, { problem, count: 1, firstAt: now, lastAt: now });
    return { repeated: false, count: 1 };
  }

  repeatedFailureCount(scope: string): number {
    return this.errors.get(scope)?.count ?? 0;
  }

  observeFrame(
    scope: string,
    bitmap: Uint8Array,
    now: number,
    options: { attemptRevision?: string; minStagnantMs?: number; recheckMs?: number; diffThreshold?: number } = {},
  ): { shouldAnalyze: boolean; reason?: 'repeated-error' | 'stagnant-screen' } {
    const minStagnantMs = options.minStagnantMs ?? 45_000;
    const recheckMs = options.recheckMs ?? 180_000;
    const diffThreshold = options.diffThreshold ?? 0.015;
    const revision = options.attemptRevision ?? '';
    const err = this.errors.get(scope);

    const state = this.visuals.get(scope) ?? {
      bitmap: undefined,
      stagnantSince: now,
      lastCheckedAt: undefined,
      lastAttemptRevision: revision,
    };

    const diff = bitmapDiffRatio(state.bitmap, bitmap);
    const hasProgress = state.bitmap !== undefined && diff > diffThreshold;
    state.bitmap = bitmap;

    if (hasProgress || state.lastAttemptRevision !== revision) {
      state.stagnantSince = now;
      state.lastAttemptRevision = revision;
      this.visuals.set(scope, state);
      if (err && err.count >= 2 && now - err.firstAt >= assistTiming.grace &&
        (state.lastCheckedAt === undefined || now - state.lastCheckedAt >= 45_000)) {
        state.lastCheckedAt = now;
        return { shouldAnalyze: true, reason: 'repeated-error' };
      }
      return { shouldAnalyze: false };
    }

    this.visuals.set(scope, state);
    if (err && err.count >= 2 &&
      (state.lastCheckedAt === undefined || now - state.lastCheckedAt >= 45_000)) {
      state.lastCheckedAt = now;
      return { shouldAnalyze: true, reason: 'repeated-error' };
    }
    if (now - state.stagnantSince >= minStagnantMs &&
      (state.lastCheckedAt === undefined || now - state.lastCheckedAt >= recheckMs)) {
      state.lastCheckedAt = now;
      return { shouldAnalyze: true, reason: 'stagnant-screen' };
    }
    return { shouldAnalyze: false };
  }

  canShow(scope: string, problem: string, now: number): boolean {
    const key = `${scope}:${problem.toLowerCase().trim()}`;
    return now >= (this.cooldowns.get(key) ?? 0);
  }

  markShown(scope: string, problem: string, now: number, cooldownMs: number = assistTiming.cooldown) {
    const key = `${scope}:${problem.toLowerCase().trim()}`;
    this.cooldowns.set(key, now + cooldownMs);
    if (this.cooldowns.size > 256) this.cooldowns.delete(this.cooldowns.keys().next().value!);
  }

  clearScope(scope: string) {
    this.errors.delete(scope);
    this.visuals.delete(scope);
  }

  reset() {
    this.errors.clear();
    this.visuals.clear();
    this.cooldowns.clear();
    this.checkEvents.clear();
  }
}

/** Records direct failed checks and avoids counting the same accepted context twice. */
export function recordObservedCheck(detector: StuckDetector, evidence: AssistEvidence, now: number) {
  const check = evidence.exercise?.checkResult;
  if (check) {
    return detector.recordCheck(
      evidence.exercise!.scope,
      check.passed,
      check.passed ? undefined : check.problem || evidence.problem,
      now,
      evidence.exercise!.updatedAt,
    );
  }
  return detector.recordCheck(evidence.scope, false, evidence.problem, now);
}

export class AssistGate {
  private current?: AssistEvidence;
  private started = 0;
  private shown?: string;

  observe(evidence: AssistEvidence, now: number) {
    if (!this.matches(evidence)) {
      if (this.current?.scope !== evidence.scope) this.shown = undefined;
      this.started = now;
    }
    this.current = evidence;
  }

  reset() { this.current = undefined; this.shown = undefined; }

  matches(evidence: AssistEvidence) {
    return this.current?.scope === evidence.scope && this.current.revision === evidence.revision && this.current.problem === evidence.problem;
  }

  ready(now: number) {
    const evidence = this.current;
    return evidence && this.shown !== evidence.problem && now - this.started >= assistTiming.grace ? evidence : undefined;
  }

  consume(evidence: AssistEvidence) { if (this.matches(evidence)) this.shown = evidence.problem; }
}

export class AssistReminder {
  private since: number | undefined;
  private next = 0;
  private count = 0;
  private muted = false;

  reset() { this.since = undefined; this.next = 0; this.count = 0; this.muted = false; }
  returned() { this.since = undefined; this.next = 0; this.count = 0; }

  due(now: number, eligible: boolean, credited: boolean): 'first' | 'repeat' | undefined {
    if (!eligible || credited) { this.returned(); return; }
    if (this.muted) return;
    this.since ??= now;
    if (this.count === 0 && now - this.since >= assistTiming.idle) { this.count = 1; this.next = now + assistTiming.repeat; return 'first'; }
    if (this.count === 1 && now >= this.next) { this.count = 2; return 'repeat'; }
  }

  mute() { this.muted = true; }
  snooze(now: number) { if (!this.muted) { this.count = 1; this.next = now + 300_000; } }
}

export function reminderIntent(text: string) {
  if (/(?:не нагадуй|вимкни|stop remind|mute)/iu.test(text)) return 'mute';
  if (/(?:ще\s*5|через\s*5|snooze|five min)/iu.test(text)) return 'snooze';
}
