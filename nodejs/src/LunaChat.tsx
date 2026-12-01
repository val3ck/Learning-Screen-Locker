import {chatIdentity,lunaSendKey,type ChatIdentity} from '../../shared/luna-chat';
import {LUNA_MAX,LUNA_MIN,lunaPreferences,lunaQuestion,type LunaOptions,type LunaPreferences} from '../../shared/luna-chat';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import '../../shared/tutor-luna.css';
import type { Step } from './lib/progress';
import {chatMarkup} from './chat-markup';

export const NODE_CHAT_LIMIT = 5;
export const NODE_CHAT_QUESTION_LIMIT = 1100;

export type NodeChatEntry =
  | { role: 'user'; question: string }
  | { role: 'assistant'; answer: string; provider?: string; model?: string };

export type BtwExchange = {
  question: string;
  answer: string;
  provider?: string;
  model?: string;
};

type ConversationState = {
  draft: string;
  code: string;
  btwMode: boolean;
  model?:string;
  btwCard: BtwExchange | null;
  pending: { question: string; btw: boolean } | null;
  error: string;
};

const emptyConversation = (): ConversationState => ({
  draft: '',
  code: '',
  btwMode: false,
  btwCard: null,
  pending: null,
  error: '',
});
const CHAT_HISTORY_KEY = 'recall.luna.nodejs.history';
const emptyHistory = (): Record<Step, NodeChatEntry[]> => ({ lecture: [], practice: [], check: [] });

function restoreHistory(lessonId: string, remember: boolean) {
  const history = emptyHistory();
  if (!remember) return history;
  try {
    const saved = JSON.parse(localStorage.getItem(CHAT_HISTORY_KEY) || 'null');
    if (saved?.lessonId !== lessonId) return history;
    for (const tab of ['lecture', 'practice', 'check'] as const) {
      const entries: unknown = saved.history?.[tab];
      if (!Array.isArray(entries)) continue;
      history[tab] = entries.slice(-LUNA_MAX).filter((entry: NodeChatEntry | null) =>
        entry?.role === 'user' ? typeof entry.question === 'string'
          : entry?.role === 'assistant' && typeof entry.answer === 'string' &&
            (entry.provider === undefined || typeof entry.provider === 'string') &&
            (entry.model === undefined || typeof entry.model === 'string'));
    }
  } catch { /* An unavailable store leaves an empty chat. */ }
  return history;
}

function detectBtwPrefix(text: string): { hasPrefix: boolean; cleanText: string } {
  const parsed=lunaQuestion(text,'');
  return {hasPrefix:parsed.btw,cleanText:parsed.question};
}

export function ChatModelMark({identity,demo=false}:{identity:ChatIdentity;demo?:boolean}){
  return <span className="chat-model-mark" style={{'--chat-hue':identity.hue} as CSSProperties}>
    <span className="chat-model-icon" aria-hidden="true">{identity.icon}</span>{identity.name}{demo?' · демо':''}
  </span>;
}

export function LunaChat({
  lessonId,
  lessonTitle,
  section,
  rememberHistory,
  configuredModel,
  open,
  setOpen,
}: {
  lessonId: string;
  lessonTitle: string;
  section: Step;
  rememberHistory: boolean;
  configuredModel?:string;
  open: boolean;
  setOpen: (open: boolean) => void;
}) {
  const [tabs, setTabs] = useState(() => ({
    lecture: emptyConversation(), practice: emptyConversation(), check: emptyConversation(),
  }));
  const [history, setHistory] = useState(() => restoreHistory(lessonId, rememberHistory));
  useEffect(() => {
    try {
      if (rememberHistory && Object.values(history).some(entries => entries.length)) {
        localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify({ lessonId, history }));
      } else {
        localStorage.removeItem(CHAT_HISTORY_KEY);
      }
    } catch { /* The current lesson can still use in-memory history. */ }
  }, [lessonId, rememberHistory, history]);

  const [prefs,setPrefs]=useState(()=>{
    try{return lunaPreferences(JSON.parse(localStorage.getItem('recall.luna.nodejs')||'null'));}catch{return lunaPreferences(undefined);}
  });
  function savePreferences(value:LunaPreferences){
    const next=lunaPreferences(value);
    setPrefs(next);
    try{localStorage.setItem('recall.luna.nodejs',JSON.stringify(next));}catch{}
  }

  const logRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);

  const current = tabs[section];
  const messages = history[section];
  const last = messages.at(-1);
  const identity = chatIdentity(current.model ?? (last?.role === 'assistant' ? last.model : undefined) ?? configuredModel, 'Luna');
  const pendingQuestion = current.pending?.question;
  const pendingBtw = current.pending?.btw;
  const updateCurrent = (patch: Partial<ConversationState>) => {
    setTabs(tabs => ({ ...tabs, [section]: { ...tabs[section], ...patch } }));
  };

  const prefixInfo = detectBtwPrefix(current.draft);
  const isBtwActive = current.btwMode || prefixInfo.hasPrefix;

  useEffect(() => {
    if (open && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [open, section, messages, current.btwCard, pendingQuestion]);

  function handleToggleBtw() {
    if (pendingQuestion) return;
    if (prefixInfo.hasPrefix) {
      updateCurrent({ btwMode: false, draft: prefixInfo.cleanText });
    } else {
      updateCurrent({ btwMode: !current.btwMode });
    }
    setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 0);
  }

  async function submitQuestion(overrideQuestion?: string, forceBtw?: boolean) {
    if (pendingQuestion) return;
    const raw = (overrideQuestion ?? current.draft).trim();
    const parsedPrefix = detectBtwPrefix(raw);
    const btw = forceBtw ?? (current.btwMode || parsedPrefix.hasPrefix);
    const effectiveQuestion = parsedPrefix.hasPrefix
      ? parsedPrefix.cleanText.trim() || 'Розкажи короткий інженерний інсайт «до речі» (/бтв): як ця тема працює під капотом у Node.js / V8 і на чому часто ловляться розробники?'
      : raw || (btw ? 'Розкажи короткий інженерний інсайт «до речі» (/бтв): як ця тема працює під капотом у Node.js / V8 і на чому часто ловляться розробники?' : '');

    if (!effectiveQuestion) return;

    updateCurrent({ error: '', pending: { question: effectiveQuestion, btw } });

    try {
      let answer = '';
      let provider:string|undefined;
      let model = configuredModel;

      const payloadQuestion = btw && !/^\/(?:btw|бтв)(?=\s|$)/iu.test(raw)
        ? `/бтв ${effectiveQuestion}`
        : raw || `/бтв ${effectiveQuestion}`;

      const luna:LunaOptions={...prefs,history:btw?[]:messages.slice(1-prefs.limit).map(message=>
        message.role==='user'?{role:'user',text:message.question.slice(0,450)}:{role:'assistant',text:message.answer.slice(0,450)}
      )};
      if (window.recallNode) {
        const res = await window.recallNode.ask({
          lesson: lessonId,
          section,
          question: payloadQuestion,
          code: current.code,
          btw,
          luna,
        });
        if (typeof res === 'string') {
          answer = res;
        } else {
          answer = res.answer;
          provider = res.provider;
          model = res.model??model;
        }
      } else {
        const response = await fetch('/api/backend-path/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Backend-Path': '1',
          },
          body: JSON.stringify({
            lesson: lessonId,
            section,
            question: payloadQuestion,
            code: current.code,
            btw,
            luna,
          }),
        });
        const data = (await response.json().catch(() => ({}))) as {
          answer?: string;
          provider?: string;
          model?: string;
          message?: string;
        };
        if (!response.ok || !data.answer) {
          throw new Error(data.message || 'Чат зараз недоступний.');
        }
        answer = data.answer;
        provider = data.provider || provider;
        model = data.model || model;
      }

      if (btw) {
        updateCurrent({
          draft: '',
          btwMode: false,
          model,
          btwCard: { question: effectiveQuestion, answer, provider, model },
        });
      } else {
        const exchange: NodeChatEntry[] = [
          { role: 'user', question: effectiveQuestion },
          { role: 'assistant', answer, provider, model },
        ];
        setHistory(history => ({ ...history, [section]: [...history[section], ...exchange].slice(-LUNA_MAX) }));
        updateCurrent({ draft: '', model });
      }
    } catch (err) {
      const msg = err instanceof Error
        ? err.message.replace(/^Error invoking remote method .*?: Error: /, '')
        : 'Чат тимчасово недоступний.';
      updateCurrent({ error: msg });
    } finally {
      updateCurrent({ pending: null });
    }
  }

  const displayedMessages: NodeChatEntry[] =
    pendingQuestion && !pendingBtw
      ? [...messages, { role: 'user' as const, question: pendingQuestion }].slice(-prefs.limit)
      : messages.slice(-prefs.limit);

  const sectionLabel =
    section === 'practice' ? 'Практика' : section === 'check' ? 'Перевірка' : 'Лекція';

  return (
    <div
      className="node-chat-widget chat-themed"
      style={{'--chat-hue':identity.hue} as CSSProperties}
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          launcherRef.current?.focus({ preventScroll: true });
        }
      }}
    >
      <button
        ref={launcherRef}
        className="node-chat-launcher"
        type="button"
        aria-expanded={open}
        aria-controls="node-chat-panel"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 0);
        }}
      >
        <ChatModelMark identity={identity} />
        {messages.length > 0 && (
          <small className="node-chat-count" aria-label={`Історія: ${Math.min(messages.length,prefs.limit)} з ${prefs.limit}`}>
            {Math.min(messages.length,prefs.limit)}/{prefs.limit}
          </small>
        )}
      </button>

      {open && (
        <section className="node-chat" id="node-chat-panel" aria-labelledby="node-chat-title">
          <header className="node-chat-header">
            <h2 id="node-chat-title">
              <ChatModelMark identity={identity} /> <span>{lessonTitle} · {sectionLabel}</span>
            </h2>
            <div className="node-chat-header-actions">
              <button
                type="button"
                className={`node-chat-btw-btn ${isBtwActive ? 'active' : ''}`}
                aria-pressed={isBtwActive}
                title="Побічне питання (/бтв) поза основною історією"
                onClick={handleToggleBtw}
              >
                /бтв
              </button>
              <button
                className="node-chat-close"
                type="button"
                aria-label="Згорнути чат"
                onClick={() => {
                  setOpen(false);
                  launcherRef.current?.focus({ preventScroll: true });
                }}
              >
                ×
              </button>
            </div>
          </header>

          <div className="node-chat-content">
            <div className="node-chat-quick-chips node-luna-controls">
              <label>Контекст <select value={prefs.limit} onChange={event=>savePreferences({...prefs,limit:Number(event.target.value)})}>
                {Array.from({length:LUNA_MAX-LUNA_MIN+1},(_,index)=>LUNA_MIN+index).map(limit=><option key={limit}>{limit}</option>)}
              </select></label>
              <button type="button" className="node-chat-chip" disabled={!!pendingQuestion} onClick={()=>{
                updateCurrent({...emptyConversation(), model: undefined});
                setHistory(history => ({ ...history, [section]: [] }));
              }}>Очистити чат</button>
              <button type="button" className="node-chat-chip" aria-pressed={prefs.minimal} onClick={()=>savePreferences({...prefs,minimal:!prefs.minimal})}>Стисло</button>
            </div>
            <p className="node-chat-note">
              Історія тримає останні <b>{prefs.limit} повідомлень</b> цієї вкладки. Натисни{' '}
              <button type="button" className="node-chat-inline-btw" onClick={handleToggleBtw}>
                /бтв
              </button>{' '}
              для побічного питання поза контекстом основної гілки.
            </p>

            { displayedMessages.length > 0 && (
              <div ref={logRef} className="node-chat-messages" role="log" aria-label={'Діалог · '+identity.name}>
                {displayedMessages.map((message, index) => (
                  <div
                    key={index}
                    className={message.role === 'user' ? 'node-chat-user' : 'node-chat-assistant'}
                  >
                    <strong>
                      {message.role === 'user'
                        ? 'Ти'
                        : <ChatModelMark identity={chatIdentity(message.model,'Luna')} demo={message.provider==='demo'} />}
                    </strong>
                    {message.role === 'user' ? <p>{message.question}</p> : <div className="node-chat-answer" dangerouslySetInnerHTML={{__html:chatMarkup(message.answer)}} />}
                  </div>
                ))}
              </div>
            )}

            {(current.btwCard || (pendingQuestion && pendingBtw)) && (
              <aside className="node-chat-btw-card" aria-label="Відповідь /бтв поза основною історією">
                <div className="node-chat-btw-top">
                  <span className="node-chat-btw-badge">/btw · До речі</span>
                  {current.btwCard && !pendingQuestion && (
                    <button
                      type="button"
                      className="node-chat-btw-dismiss"
                      aria-label="Закрити підказку /бтв"
                      onClick={() => updateCurrent({ btwCard: null })}
                    >
                      ×
                    </button>
                  )}
                </div>
                <p className="node-chat-btw-q">
                  <b>Ти:</b> {pendingQuestion && pendingBtw ? pendingQuestion : current.btwCard?.question}
                </p>
                {pendingQuestion && pendingBtw ? (
                  <p className="node-chat-btw-a muted">Чекаємо на відповідь…</p>
                ) : (
                  <><strong><ChatModelMark identity={chatIdentity(current.btwCard?.model,identity.name)} /></strong><div className="node-chat-btw-a node-chat-answer" dangerouslySetInnerHTML={{__html:chatMarkup(current.btwCard?.answer || '')}} /></>
                )}
              </aside>
            )}

            <form
              onSubmit={event => {
                event.preventDefault();
                void submitQuestion();
              }}
            >
              <div className="node-chat-label-row">
                <label htmlFor="node-chat-question">
                  {isBtwActive ? 'Побічне запитання (/бтв)' : 'Твоє запитання'}
                </label>
                <div className="node-chat-quick-chips">
                  <button
                    type="button"
                    className={`node-chat-chip ${isBtwActive ? 'active' : ''}`}
                    onClick={handleToggleBtw}
                  >
                    {isBtwActive ? '✓ /бтв увімкнено' : '+ /бтв'}
                  </button>
                  <button
                    type="button"
                    className="node-chat-chip"
                    disabled={!!pendingQuestion}
                    title="Миттєвий інженерний факт /бтв по темі уроку без зміни історії"
                    onClick={() => void submitQuestion('', true)}
                  >
                    ⚡ /бтв інсайт
                  </button>
                </div>
              </div>

              <textarea
                ref={textareaRef}
                id="node-chat-question"
                rows={2}
                maxLength={NODE_CHAT_QUESTION_LIMIT}
                readOnly={!!pendingQuestion}
                value={current.draft}
                onChange={e => updateCurrent({ draft: e.target.value })}
                onKeyDown={e => {
                  if (lunaSendKey(e.nativeEvent,'code')) {
                    e.preventDefault();
                    void submitQuestion();
                  }
                }}
                placeholder={
                  isBtwActive
                    ? 'Побічне питання (/бтв) або залиш порожнім і натисни Запитати для інсайту…'
                    : 'Наприклад: чому тут проміс блокує чергу або як почати практику?'
                }
              />

              <details className="node-chat-code-details" open={section === 'practice' || undefined}>
                <summary>Додати фрагмент коду або помилку</summary>
                <textarea
                  id="node-chat-code"
                  rows={3}
                  maxLength={2600}
                  readOnly={!!pendingQuestion}
                  value={current.code}
                  onChange={e => updateCurrent({ code: e.target.value })}
                  placeholder="Встав код, власні тести або стек помилки…"
                />
                <button type="button" className="button secondary" disabled={!!pendingQuestion || !current.code.trim()}
                  onClick={() => void submitQuestion('Зроби рев’ю мого коду й доданих тестів. Назви один конкретний фрагмент, який варто спростити, і поясни чому. Окремо підкажи, який граничний випадок варто перевірити, щоб зберегти поведінку. Якщо все читається добре, скажи це. Не переписуй розв’язок і не стверджуй, що запускав тести.', false)}>
                  Переглянути мій код
                </button>
              </details>

              <div className="node-chat-actions">
                <p className="node-chat-status" role="status">
                  {pendingQuestion ? 'Чекаємо на відповідь…' : current.error}
                </p>
                <button
                  className="button primary"
                  type="submit"
                  title="Enter — надіслати · Shift+Enter — новий рядок"
                  aria-keyshortcuts="Enter"
                  disabled={!!pendingQuestion || (!current.draft.trim() && !isBtwActive)}
                >
                  {isBtwActive ? 'Запитати /бтв' : 'Запитати'}
                </button>
              </div>
            </form>
          </div>
        </section>
      )}
    </div>
  );
}
