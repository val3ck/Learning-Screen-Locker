import { BrowserWindow, powerMonitor } from 'electron';
import { NodeIdlePause } from '../src/core/node-helper';
import { dispatchAssistHighlight } from './assist-highlight';
import {
  idleReminderText,
  normalizeAssistSettings,
  type AssistSettings,
  type AssistTarget,
  type ExerciseContext,
} from '../src/core/study-assist';
import type { StudyAssist } from './study-assist';
import type { AssistVersionsService } from './assist-versions';

export interface ActiveCourseBridge {
  course: string;
  sessionId?: string;
  window: () => BrowserWindow | null;
  isRunning: () => boolean;
  pause: (minutes?: number) => Promise<unknown> | unknown;
  resume: () => Promise<unknown> | unknown;
  focus: () => void;
  highlight?: (target: AssistTarget) => Promise<{ highlighted: boolean; needsClarification?: boolean; reason?: string }>;
  status: () => Record<string, unknown>;
}

export class AssistCoordinator {
  private readonly contexts = new Map<string, ExerciseContext>();
  private readonly idlePauses = new Map<string, NodeIdlePause>();
  private activeCourseKey?: string;

  constructor(private options: {
    assist: StudyAssist;
    versions: AssistVersionsService;
    settings: () => AssistSettings;
    resolveActiveCourse: () => ActiveCourseBridge | undefined;
    suggestChangeAfterRepeats?: (ctx: ExerciseContext, repeatCount: number) => void;
  }) {}

  updateContext(ctx: ExerciseContext) {
    const prefs = normalizeAssistSettings(this.options.settings());
    if (!prefs.enabled) return;
    const stamped: ExerciseContext = { ...ctx, updatedAt: new Date().toISOString() };
    // The renderer observation that follows this update must carry the same
    // event ID so one check is not counted twice.
    ctx.updatedAt = stamped.updatedAt;
    this.contexts.set(ctx.course, stamped);
    this.activeCourseKey = ctx.course;

    if (ctx.checkResult) {
      const res = this.options.assist.recordCheckResult(ctx.scope, ctx.checkResult.passed, ctx.checkResult.problem, stamped.updatedAt);
      // Stage 11: suggest task/hint improvement after repeated difficulties (>= 3 identical failures)
      if (!ctx.checkResult.passed && res.count >= 3 && prefs.features.versioning) {
        this.options.suggestChangeAfterRepeats?.(stamped, res.count);
      }
    }
  }

  getActiveContext(course?: string): ExerciseContext | null {
    const key = course ?? this.activeCourseKey;
    return key ? this.contexts.get(key) ?? null : null;
  }

  clearAll() {
    this.contexts.clear();
    this.idlePauses.clear();
    this.activeCourseKey = undefined;
  }

  /**
   * Unified 5-minute + 30-second idle auto-pause for non-Node courses
   * (SQL, English, Docker, Git/Vim/Linux, Folder courses). NodeNight runs its own controller.
   */
  tickIdle() {
    const prefs = normalizeAssistSettings(this.options.settings());
    if (!prefs.enabled || !prefs.features.reminders) return;

    const bridge = this.options.resolveActiveCourse();
    if (!bridge || bridge.course === 'Node.js' || !bridge.isRunning()) return;
    const win = bridge.window();
    if (!win || win.isDestroyed()) return;

    const scope = `${bridge.course}:${bridge.sessionId ?? 'main'}`;
    let pause = this.idlePauses.get(scope);
    if (!pause) { pause = new NodeIdlePause(); this.idlePauses.set(scope, pause); }

    const now = Date.now();
    const idle = powerMonitor.getSystemIdleTime();
    const toastActive = this.options.assist.isReminderToastActive(scope);
    const toastInteracting = this.options.assist.isToastInteracting();

    if (idle < 300) {
      if (toastActive && (toastInteracting || !win.isFocused())) {
        if (toastInteracting) pause.cancel();
        return;
      }
      pause.returned();
      this.options.assist.dismissNodeReminder(scope);
      return;
    }

    if (prefs.features.autoPause && pause.expired(now)) {
      pause.paused();
      this.options.assist.dismissNodeReminder(scope);
      void Promise.resolve(bridge.pause(20)).then(() => {
        this.options.assist.notify(win, bridge.course, 'Заняття поставлено на паузу після бездіяльності. Прогрес збережено.');
      });
      return;
    }

    if (!pause.due(now, idle)) return;
    const ctx = this.getActiveContext(bridge.course);
    const text = idleReminderText(this.options.assist.captureModeFor(false), bridge.course, ctx?.lessonTitle);
    const valid = () => bridge.isRunning() && !win.isDestroyed();
    this.options.assist.courseReminder(
      scope,
      bridge.course,
      win,
      text,
      prefs.features.autoPause,
      valid,
      () => pause!.shown(Date.now(), prefs.features.autoPause),
      action => {
        pause!.answer(action, Date.now());
        if (action === 'pause') void bridge.pause(20);
        if (action === 'open') bridge.focus();
      },
    );
  }

  /** Unified allowlisted MCP tool executor across ALL Recall courses (Stage 10 & 12). */
  async handleMcpTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    const prefs = normalizeAssistSettings(this.options.settings());
    if (!prefs.enabled || !prefs.features.mcp) {
      throw Error('Локальний MCP вимкнено в налаштуваннях AI Helper.');
    }

    const bridge = this.options.resolveActiveCourse();
    if (name === 'recall_status') {
      return bridge ? bridge.status() : { active: false, course: null };
    }
    if (!bridge) throw Error('Немає активної вправи Recall.');
    if (args.sessionId && bridge.sessionId && args.sessionId !== bridge.sessionId) {
      throw Error('sessionId не збігається з поточною активною сесією.');
    }

    if (name === 'recall_exercise_context') {
      return { course: bridge.course, context: this.getActiveContext(bridge.course) };
    }
    if (name === 'recall_open_exercise') {
      bridge.focus();
      return { ok: true, course: bridge.course };
    }
    if (name === 'recall_timer') {
      if (args.action === 'pause') {
        const minutes = typeof args.minutes === 'number' ? args.minutes : 5;
        await bridge.pause(minutes);
        return { ok: true, action: 'pause', minutes, course: bridge.course };
      }
      await bridge.resume();
      return { ok: true, action: 'resume', course: bridge.course };
    }
    if (name === 'recall_show_help') {
      const win = bridge.window();
      if (!win || win.isDestroyed()) throw Error('Вікно вправи недоступне.');
      const text = String(args.text ?? '').trim().slice(0, 1200);
      const shown = this.options.assist.showHelp(win, bridge.course, text, () => !win.isDestroyed(), () => bridge.focus());
      return { ok: shown, course: bridge.course };
    }
    if (name === 'recall_highlight_target') {
      if (!prefs.features.highlights) throw Error('Позначки на екрані вимкнені в налаштуваннях.');
      const confidence = typeof args.confidence === 'number' ? args.confidence : 0.8;
      if (confidence < 0.6) {
        return {
          highlighted: false,
          needsClarification: true,
          reason: 'Невпевнені координати цілі. Спочатку уточни у користувача, яку частину підсвітити.',
        };
      }
      const target: AssistTarget = {
        key: typeof args.targetId === 'string' ? args.targetId : undefined,
        line: typeof args.line === 'number' ? args.line : undefined,
        offset: typeof args.offset === 'number' ? args.offset : undefined,
        label: typeof args.label === 'string' ? args.label : undefined,
        confidence,
      };
      if (bridge.highlight) return bridge.highlight(target);
      const win = bridge.window();
      if (!win || win.isDestroyed()) throw Error('Вікно вправи недоступне.');
      return { ...await dispatchAssistHighlight(win.webContents, target), course: bridge.course };
    }
    throw Error('Недозволена MCP-дія.');
  }
}
