import { BrowserWindow, powerMonitor } from 'electron';
import { NodeIdlePause } from '../src/core/node-helper';
import { dispatchAssistHighlight } from './assist-highlight';
import { validRecallToolArguments } from './recall-mcp';
import {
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
  working?: () => boolean;
}

export class AssistCoordinator {
  private readonly contexts = new Map<string, ExerciseContext>();
  private readonly idlePauses = new Map<string, NodeIdlePause>();
  private awaySince = new Map<string,number>();
  private activeCourseKey?: string;

  constructor(private options: {
    assist: StudyAssist;
    versions: AssistVersionsService;
    settings: () => AssistSettings;
    resolveActiveCourse: () => ActiveCourseBridge | undefined;
    testDesktop?: boolean;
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
      const res = this.options.assist.recordCheckResult(ctx.scope, ctx.checkResult.passed, ctx.checkResult.problem, ctx.checkResult.id??stamped.updatedAt);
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
    this.awaySince.clear();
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
    if (!bridge || bridge.course === 'Node.js' || !bridge.isRunning() || bridge.status().paused) {
      this.awaySince.clear();
      return;
    }
    const win = bridge.window();
    if (!win || win.isDestroyed()) return;

    const scope = `${bridge.course}:${bridge.sessionId ?? 'main'}`;
    let pause = this.idlePauses.get(scope);
    if (!pause) { pause = new NodeIdlePause(); this.idlePauses.set(scope, pause); }

    const now = Date.now();
    const idle = this.options.testDesktop ? 0 : powerMonitor.getSystemIdleTime();
    for(const key of this.awaySince.keys())if(key!==scope)this.awaySince.delete(key);
    const working=bridge.working?.()??win.isFocused();
    if(working)this.awaySince.delete(scope);
    else if(!this.awaySince.has(scope))this.awaySince.set(scope,now);
    const awaySeconds=(now-(this.awaySince.get(scope)??now))/1000;
    const effectiveIdle=Math.max(idle, this.options.testDesktop && awaySeconds >= 12 ? 300 : awaySeconds);
    const toastActive = this.options.assist.isReminderToastActive(scope);
    const toastInteracting = this.options.assist.isToastInteracting();

    if (effectiveIdle < 300) {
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
      void this.runTool('recall_timer',{action:'pause',minutes:20,sessionId:bridge.sessionId}).then(() => {
        this.options.assist.notify(win, bridge.course, 'Заняття поставлено на паузу після бездіяльності. Прогрес збережено.');
      }).catch(()=>{});
      return;
    }

    if (!pause.due(now, effectiveIdle)) return;
    const ctx = this.getActiveContext(bridge.course);
    const valid = () => bridge.isRunning() && !bridge.status().paused && !win.isDestroyed() &&
      ((!this.options.testDesktop && powerMonitor.getSystemIdleTime() >= 300) || !(bridge.working?.() ?? win.isFocused()));
    this.options.assist.courseReminder(
      scope,
      bridge.course,
      win,
      ctx?.lessonTitle,
      prefs.features.autoPause,
      valid,
      () => pause!.shown(Date.now(), prefs.features.autoPause),
      action => {
        pause!.answer(action, Date.now());
        if (action === 'pause') void this.runTool('recall_timer',{action:'pause',minutes:20,sessionId:bridge.sessionId}).catch(()=>{});
        if (action === 'open') bridge.focus();
      },
    );
  }

  /** Unified allowlisted MCP tool executor across ALL Recall courses (Stage 10 & 12). */
  async handleMcpTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    if(!normalizeAssistSettings(this.options.settings()).features.mcp)throw Error('Локальний MCP вимкнено в налаштуваннях AI Helper.');
    return this.runTool(name,args);
  }

  async runTool(name:string,args:Record<string,unknown>):Promise<unknown>{
    const prefs=normalizeAssistSettings(this.options.settings());
    if(!prefs.enabled||!validRecallToolArguments(name,args))throw Error('Дія AI Helper недоступна.');
    const bridge = this.options.resolveActiveCourse();
    if (name === 'recall_status') {
      return bridge ? bridge.status() : { active: false, course: null };
    }
    if (!bridge||!bridge.isRunning()) throw Error('Немає активної вправи Recall.');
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
        return { ok: true, paused:true, action: 'pause', minutes, course: bridge.course };
      }
      await bridge.resume();
      return { ok: true, paused:false, minutes:0, action: 'resume', course: bridge.course };
    }
    if (name === 'recall_show_help') {
      const win = bridge.window();
      if (!win || win.isDestroyed()) throw Error('Вікно вправи недоступне.');
      const text = String(args.text ?? '').trim().slice(0, 1200);
      const shown = this.options.assist.showHelp(win, bridge.course, text, () => !win.isDestroyed() && bridge.isRunning(), () => bridge.focus());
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
