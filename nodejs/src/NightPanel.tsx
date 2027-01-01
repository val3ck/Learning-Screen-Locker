import type { LunaOptions } from '../../shared/luna-chat';
import type {CodeAssessment} from '../../shared/node-code-review';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Step } from './lib/progress';

export interface NightStep {
  id: string;
  lessonId: string;
  lesson: string;
  module: string;
  section: Step;
  minutes: number;
  title: string;
  criteriaDone: number;
  criteriaTotal: number;
  lessonsDone: number;
  lessonsTotal: number;
}
export interface NightView {
  deadline: number;
  phase: 'loading' | 'learning' | 'editor' | 'wrap-up' | 'finished';
  step: NightStep;
  lectureRead: boolean;
  criteriaDone: number;
  criteriaRequired: number;
  lessonDone: boolean;
  chatModel?:string;
  reviewPriority?:string[];
  practice?:{remainingMs:number;pausedUntil?:number;canExit:boolean;pauseMinutes:number};
}
type Ask = { lesson: string; section: Step; question: string; code: string; testOutput?: string; btw?: boolean; luna?:LunaOptions };
declare global {
  interface Window {
    recallNode?: {
      ready(): Promise<NightView>;
      subscribe(render: (state: NightView) => void): () => void;
      act(action: 'editor' | 'exit' | 'pause' | 'resume'): Promise<void>;
      ask(request: Ask): Promise<string | { answer: string; provider?: string; model?: string }>;
      review(request: { lesson: string; code: string }): Promise<CodeAssessment>;
    };
  }
}

export function useNightView() {
  const [view, setView] = useState<NightView | null>(null);
  useEffect(() => {
    if (!window.recallNode) return;
    let disposed = false;
    const remove = window.recallNode.subscribe(state => { if (!disposed) setView(state); });
    void window.recallNode.ready().then(state => { if (!disposed) setView(state); }).catch(() => {});
    return () => { disposed = true; remove(); };
  }, []);
  useEffect(() => {
    if (!view?.step.lessonId || view.phase === 'finished') return;
    const route = '#/lesson/' + view.step.lessonId;
    if (location.hash !== route) location.hash = route;
  }, [view?.step.id]);
  return view;
}

export function NightPanel({ view, save }: { view: NightView; save: () => Promise<void> }) {
  const bar = useRef<HTMLElement>(null);
  // Keep lesson tabs and keyboard focus below every wrapped row of session controls.
  useLayoutEffect(() => {
    const element = bar.current;
    const workspace = element?.parentElement;
    if (!element || !workspace) return;
    const syncHeight = () => workspace.style.setProperty('--session-height', element.offsetHeight + 'px');
    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(element);
    return () => {
      observer.disconnect();
      workspace.style.removeProperty('--session-height');
    };
  }, []);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState('');
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const paused = view.practice?.pausedUntil!==undefined;
  const remaining = paused?view.practice!.pausedUntil!-now:view.practice?.remainingMs??view.deadline-now;
  const seconds = Math.max(0,Math.ceil(remaining/1000));
  const elapsed = view.phase === 'wrap-up';
  const canExit = view.lessonDone || (view.practice?.canExit??elapsed);
  const time = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  async function act(action: 'editor' | 'exit' | 'pause' | 'resume') {
    try { setError(''); await save(); await window.recallNode!.act(action); }
    catch (e) { setError((e as Error).message); }
  }
  return <aside ref={bar} className="night-bar" aria-label="Нічна сесія Node.js">
    <div className="night-bar-content">
      <div>
        <strong>{view.lessonDone ? 'Урок завершено' : elapsed ? 'Час минув — можна закруглятись' : (paused?'Пауза · ':'Node.js · ') + time}</strong>
        <p>{view.lessonDone ? view.step.lesson : elapsed ? 'Можна зберегти частковий результат.' : view.step.title}</p>
        <p className="night-counts">Лекція {view.lectureRead ? 1 : 0}/1 · Практика {Math.min(view.criteriaDone, view.criteriaRequired)}/{view.criteriaRequired}</p>
      </div>
      <div className="night-actions">
        {view.phase==='learning'&&view.practice&&<button className="button secondary" onClick={()=>void act(paused?'resume':'pause')}>{paused?'Продовжити зараз':'Пауза · '+view.practice.pauseMinutes+' хв'}</button>}
        {!paused && view.phase==='learning' && view.lectureRead && <button className="button secondary" onClick={() => void act('editor')}>Практика в редакторі</button>}
        {canExit && <button className="button secondary" onClick={() => void act('exit')}>Зберегти й вийти</button>}
      </div>
    </div>
    {error && <p className="night-error" role="alert">{error}</p>}
  </aside>;
}
