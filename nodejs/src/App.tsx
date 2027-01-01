import { Children, Suspense, isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import { MDXProvider } from '@mdx-js/react';
import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, BookOpen, Braces, Check, CheckCheck, ChevronDown, ChevronRight, Circle, CircleCheck, Clipboard, Clock3, Code2, Download, ExternalLink, FileCode2, Flame, GitBranch, GraduationCap, LayoutGrid, Lightbulb, ListChecks, LockKeyhole, Menu, Play, Plus, RotateCcw, Search, ShieldCheck, Sparkles, Terminal, Upload, X } from 'lucide-react';
import { lessons, modules, lessonBodies, lessonById, moduleById, prerequisitesFor } from './content/course';
import type { CourseModule, Lesson, Quiz, Track } from './content/schema';
import { plannedReviews } from './lib/adaptive-review';
import { finishWarmup } from './lib/progress';
import { buildSession } from './lib/session';
import { canComplete, completeLesson, currentCodeReview, dueReviews, freshProgress, getLessonProgress, isComplete, isUnlocked, nextLesson, parseProgress, passedCodeReview, progressSummary, readProgress, requiredPracticeChecks, recordCodeReview, reviewLesson, STORAGE_KEY, updateLesson, type Progress, type Step } from './lib/progress';
import { downloadBlob, downloadLab } from './lib/labs';
import { labGuide } from './lib/lab-guide';
import { useProgressSync } from './lib/progress-sync';
import { NightPanel, useNightView } from './NightPanel';
import { LunaChat } from './LunaChat';
import { CodeReview } from './CodeAssessment';
import type { NodeDraft } from '../../shared/node-chat-context';
import { NODE_REVIEW_PASS } from '../../shared/node-code-review';
import './night.css';

type Change = (updater: (progress: Progress) => Progress) => void;
const tracks: { id: Track; label: string }[] = [{ id: 'core', label: 'Основний шлях' }, { id: 'react', label: 'React' }, { id: 'advanced', label: 'Підсилення (Go + Черги)' }];
const coreModules = modules.filter(m => m.track === 'core');
const coreHoursMin = coreModules.reduce((sum, m) => sum + m.hours[0], 0);
const coreHoursMax = coreModules.reduce((sum, m) => sum + m.hours[1], 0);
const reactModule = modules.find(m => m.track === 'react');
function useRoute() {
  const [hash, setHash] = useState(location.hash || '#/roadmap');
  useEffect(() => { const handle = () => setHash(location.hash || '#/roadmap'); addEventListener('hashchange', handle); return () => removeEventListener('hashchange', handle); }, []);
  const [page, id] = hash.replace(/^#\/?/, '').split('/');
  return { page, id, hash };
}
const href = (id: string, practice = false) => `#/${practice ? 'practice' : 'lesson'}/${id}`;
function textOf(node: ReactNode): string {
  return Children.toArray(node).map(child => typeof child === 'string' || typeof child === 'number' ? String(child) : isValidElement<{ children?: ReactNode }>(child) ? textOf(child.props.children) : '').join('');
}
const codeLanguages: Record<string, string> = {
  js: 'JavaScript', javascript: 'JavaScript', ts: 'TypeScript', typescript: 'TypeScript',
  bash: 'Bash', sh: 'Shell', sql: 'SQL', json: 'JSON', http: 'HTTP', yaml: 'YAML', text: 'Текст',
};

function CodeBlock({ children }: { children?: ReactNode }) {
  const language = isValidElement<{ className?: string }>(children)
    ? children.props.className?.match(/language-([\w-]+)/)?.[1] : undefined;
  const label = language ? codeLanguages[language] ?? language : 'Приклад';
  const [copied, setCopied] = useState(false);
  async function copy() { try { await navigator.clipboard.writeText(textOf(children)); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { setCopied(false); } }
  return <div className="code-wrap"><span className="code-language">{label}</span><button className="copy-button" onClick={copy} aria-label="Скопіювати код">{copied ? <Check size={15} /> : <Clipboard size={15} />}{copied ? 'Скопійовано' : 'Копіювати'}</button><pre tabIndex={0} aria-label={label}>{children}</pre></div>;
}
const mdxComponents = { pre: CodeBlock, a: ({ children, href: url }: { children?: ReactNode; href?: string }) => <a href={url} target="_blank" rel="noreferrer">{children}</a> };
function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); return () => { if (dialog.current?.open) dialog.current.close(); }; }, []);
  return <dialog ref={dialog} className={`modal ${wide ? 'wide' : ''}`} onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === dialog.current) onClose(); }} aria-labelledby="modal-title"><div className="modal-inner"><div className="section-heading"><h2 id="modal-title">{title}</h2><button className="icon-button" onClick={onClose} aria-label="Закрити"><X size={21} /></button></div>{children}</div></dialog>;
}

export function App() {
  const initial = useRef<ReturnType<typeof readProgress> | null>(null);
  if (!initial.current) { try { initial.current = readProgress(window.localStorage); } catch { initial.current = { progress: freshProgress(), error: 'Сховище браузера недоступне. Прогрес працює до закриття вкладки; користуйся експортом.' }; } }
  const [progress, setProgress] = useState(initial.current.progress);
  const [storageError, setStorageError] = useState('');
  const progressRef = useRef(progress);
  const night = useNightView();
  const [toast, setToast] = useState('');
  const [sessionOpen, setSessionOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [lunaOpen, setLunaOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState<NodeDraft | null>(null);
  const [pendingImport, setPendingImport] = useState<Progress | null>(null);
  const [search, setSearch] = useState('');
  const route = useRoute(); const main = useRef<HTMLElement>(null); const importInput = useRef<HTMLInputElement>(null);
  const summary = progressSummary(progress); const next = nextLesson(progress); const due = dueReviews(progress);
  function accept(value: Progress) {
    progressRef.current = value;
    setProgress(value);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(value)); setStorageError(''); }
    catch { setStorageError('Браузер не зберіг зміни. Експортуй прогрес перед закриттям.'); }
  }
  const bridge = useProgressSync(progressRef, accept, initial.current.error ?? '');
  const change: Change = updater => {
    const value = updater(progressRef.current);
    if (value === progressRef.current) return;
    accept(value);
    void bridge.sync();
  };
  async function saveNightProgress() {
    await bridge.sync();
    await bridge.sync();
  }
  const chatLesson = lessonById.get(route.id) ?? (night ? lessonById.get(night.step.lessonId) : undefined) ?? next ?? lessons[0];
  const chatLessonState = getLessonProgress(progress, chatLesson.id);
  useEffect(() => { setMenuOpen(false); setSearch(''); main.current?.focus(); window.scrollTo({ top: 0, behavior: 'instant' }); }, [route.hash]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 4500); return () => clearTimeout(timer); }, [toast]);
  function exportProgress() { downloadBlob(new Blob([JSON.stringify(progress, null, 2)], { type: 'application/json' }), `backend-path-${new Date().toISOString().slice(0, 10)}.json`); setToast('Файл прогресу підготовлено до завантаження.'); }
  async function importProgress(file?: File) { if (!file) return; try { if (file.size > 1024 * 1024) throw new Error('Файл завеликий. Максимум — 1 МБ.'); setPendingImport(parseProgress(JSON.parse(await file.text()))); } catch (e) { setToast(e instanceof Error ? e.message : 'Не вдалося прочитати файл.'); } finally { if (importInput.current) importInput.current.value = ''; } }
  const nav = [
    { page: 'roadmap', title: 'Мій роадмап', icon: GitBranch }, { page: 'catalog', title: 'Усі уроки', icon: BookOpen },
    { page: 'practice', title: 'Практика', icon: Terminal }, { page: 'review', title: 'Повторення', icon: RotateCcw }, { page: 'progress', title: 'Мій прогрес', icon: LayoutGrid },
  ];
  const pageTitle = route.page === 'lesson' ? moduleById.get(lessonById.get(route.id)?.moduleId ?? '')?.title ?? 'Урок' : nav.find(n => n.page === route.page)?.title ?? 'Backend Path';
  return <div className="app-shell">
    <a className="skip-link" href="#main-content" onClick={e => { e.preventDefault(); main.current?.focus(); }}>До основного вмісту</a>
    <aside className={`sidebar ${menuOpen ? 'open' : ''}`} aria-label="Основна навігація">
      <a className="brand" href="#/roadmap" aria-label="Backend Path, на головну"><span className="brand-symbol recall-course-icon"><Code2 size={24} aria-hidden="true" /></span><span>backend<span className="brand-light">path</span><span className="brand-dot">.</span><small>STRONG JUNIOR ROADMAP</small></span></a>
      <div className="sidebar-label">НАВЧАЛЬНИЙ ПРОСТІР</div>
      <nav>{nav.map(({ page, title, icon: Icon }) => <a key={page} className={`nav-link ${route.page === page || (page === 'roadmap' && route.page === 'lesson') ? 'active' : ''}`} href={`#/${page}`} aria-current={route.page === page ? 'page' : undefined}><Icon size={19} /><span>{title}</span>{page === 'review' && due.length > 0 && <span className="nav-count">{due.length}</span>}</a>)}</nav>
      <div className="sidebar-label track-label">ТВІЙ СТЕК</div><div className="stack-tags"><span>TS</span><span>Node.js</span><span>NestJS</span><span>Postgres</span><span>Docker</span></div>
      <div className="sidebar-bottom"><div className="sidebar-progress"><span>Основний маршрут <b>{summary.percent}%</b></span><div className="mini-meter"><span style={{ width: `${summary.percent}%` }} /></div><small>{summary.done} із {summary.total} уроків завершено</small></div><button className="sidebar-help" onClick={() => setAboutOpen(true)}><Lightbulb size={17} />Як тут навчатися<ArrowUpRight size={15} /></button><div className="local-badge"><span className="status-dot" />{storageError || bridge.error ? 'Збереження потребує уваги' : bridge.status}</div></div>
    </aside>
    <div className="workspace"><header className="topbar"><div className="breadcrumbs"><button className="icon-button mobile-menu" aria-label="Відкрити навігацію" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Menu size={22} /></button><span className="crumb-root">Мій простір</span><ChevronRight size={14} /><span>{pageTitle}</span></div><div className="topbar-actions"><span className="self-paced"><span className="status-dot" />{night ? 'Заняття в Recall' : 'У власному темпі'}</span><button className="avatar" onClick={() => location.hash = '/progress'} aria-label="Відкрити мій прогрес">Я</button></div></header>
      {(storageError || bridge.error) && <div className="storage-alert" role="alert"><ShieldCheck size={18} /><span>{storageError || bridge.error}</span><button onClick={exportProgress}>Експорт</button></div>}
      {night && <NightPanel view={night} save={saveNightProgress} />}
      <main ref={main} id="main-content" tabIndex={-1}>
        {route.page === 'roadmap' && <Roadmap progress={progress} change={change} onSession={() => setSessionOpen(true)} />}
        {route.page === 'catalog' && <Catalog progress={progress} query={search} setQuery={setSearch} />}
        {route.page === 'practice' && !route.id && <PracticeIndex progress={progress} />}
        {route.page==='lesson' && !isComplete(progress,route.id) && lessonById.has(route.id) &&
          <LunaWarmup key={route.id} progress={progress} change={change} priority={night?.reviewPriority} />}
        {(route.page === 'lesson' || (route.page === 'practice' && route.id)) && <LessonView key={`${route.page}-${route.id}`} lesson={lessonById.get(route.id)} progress={progress} change={change} practiceOnly={route.page === 'practice'} nightSection={night?.step.lessonId === route.id && night.phase !== 'finished' ? night.step.section : undefined} notify={setToast} onReviewCode={() => setLunaOpen(true)} onChatDraft={setChatDraft} />}
        {route.page === 'review' && <Review progress={progress} change={change} />}
        {route.page === 'progress' && <ProgressPage progress={progress} change={change} onExport={exportProgress} onImport={() => importInput.current?.click()} />}
        {!['roadmap', 'catalog', 'practice', 'lesson', 'review', 'progress'].includes(route.page) && <Empty icon={<Search size={34} />} title="Цю сторінку не знайдено" text="Повернися до карти — твій прогрес збережено." action={<a href="#/roadmap" className="button primary">Відкрити роадмап<ArrowRight size={16} /></a>} />}
      </main><footer className="footer"><span><Braces size={15} /> Знання набувають сенсу в коді.</span><span>JavaScript & TypeScript · Українською</span></footer>
    </div>
    <LunaChat key={`${chatLesson.id}:${chatLessonState.completedAt ?? 'active'}`}
      lessonId={chatLesson.id} lessonTitle={chatLesson.title} section={chatLessonState.step}
      rememberHistory={!chatLessonState.completedAt} configuredModel={night?.chatModel}
      open={lunaOpen} setOpen={setLunaOpen} chatDraft={chatDraft} />
    <input ref={importInput} type="file" accept="application/json,.json" hidden aria-label="Імпорт прогресу" onChange={e => void importProgress(e.target.files?.[0])} />
    {toast && <div className="toast" role="status"><CircleCheck size={18} />{toast}<button className="icon-button" onClick={() => setToast('')} aria-label="Закрити повідомлення"><X size={16} /></button></div>}
    {sessionOpen && <Modal title="Скільки часу маєш сьогодні?" onClose={() => setSessionOpen(false)}><p className="muted">Одна посильна сесія. Можна зупинитися й продовжити з цього ж місця.</p><div className="duration-options">{([60, 90, 120] as const).map(minutes => <button key={minutes} className={progress.duration === minutes ? 'selected' : ''} onClick={() => change(p => ({ ...p, duration: minutes }))}><Clock3 size={19} /><b>{minutes} хв</b><small>{minutes === 60 ? 'Зосередитись' : minutes === 90 ? 'Зануритись' : 'Попрактикуватись'}</small></button>)}</div><SessionPlan progress={progress} /><a className="button primary full" href={next ? href(next.id) : '#/review'} onClick={() => setSessionOpen(false)}><Play size={16} />Почати сесію<ArrowRight size={17} /></a></Modal>}
    {aboutOpen && <Modal title="Маленькі кроки. Справжні навички." onClose={() => setAboutOpen(false)}><div className="how-it-works"><p><b>01 · Зрозумій.</b> Прочитай коротку лекцію, запусти приклад, спробуй пояснити його своїми словами.</p><p><b>02 · Застосуй.</b> Завантаж лабораторну, реалізуй завдання у своєму редакторі, перевір результат тестами.</p><p><b>03 · Перевір.</b> Підтверди критерії практики та виконай інтерактивну вправу. Підказки й розбір завжди доступні.</p><p><b>04 · Повернись.</b> Після завершення урок потрапляє в повторення. Твій графік визначаєш ти.</p><p className="note">Оцінка {coreHoursMin}–{coreHoursMax} годин охоплює практику й міні-проєкти Strong Junior маршруту (зайвий CS/DevOps оверхед прибрано). Прогрес синхронізується між цим сайтом і Recall. Експорт створює копію для перенесення.</p></div></Modal>}
    {pendingImport && <Modal title="Відновити прогрес із файлу?" onClose={() => setPendingImport(null)}><p>У файлі завершено <b>{progressSummary(pendingImport).done}</b> основних уроків. Збережені завершені уроки об’єднаються. Якщо нотатки різняться, браузер збереже твою копію.</p><div className="button-row"><button className="button secondary" onClick={exportProgress}><Download size={16} />Зберегти поточний</button><button className="button primary" onClick={() => { change(() => pendingImport); setPendingImport(null); setToast('Прогрес відновлено. Можна продовжувати.'); }}>Відновити<Check size={16} /></button></div></Modal>}
  </div>;
}

function SessionPlan({ progress }: { progress: Progress }) {
  const plan = buildSession(progress, progress.duration);
  return <ol className="session-plan">{plan.map((item, index) => <li key={index}><span className={`session-marker ${item.kind}`} /><span>{item.title}</span><b>{item.minutes} хв</b></li>)}</ol>;
}
function Roadmap({ progress, change, onSession }: { progress: Progress; change: Change; onSession: () => void }) {
  const [track, setTrack] = useState<Track>('core'); const [query, setQuery] = useState('');
  const next = nextLesson(progress); const summary = progressSummary(progress);
  const [expanded, setExpanded] = useState<string | null>(next?.moduleId ?? 'setup');
  const filtered = modules.filter(m => m.track === track && (`${m.title} ${m.description} ${lessons.filter(l => l.moduleId === m.id).map(l => l.title).join(' ')}`).toLocaleLowerCase('uk').includes(query.toLocaleLowerCase('uk')));
  return <div className="page roadmap-page"><section className="hero"><div className="hero-copy"><div className="eyebrow"><span className="tiny-line" />JAVASCRIPT / TYPESCRIPT</div><h1>Від першої функції<br />до <span>надійного бекенду.</span></h1><p>Зрозумій концепт. Напиши код. Побач результат.<br className="desktop-break" /> Твій особистий маршрут — крок за кроком.</p><div className="button-row"><a href={next ? href(next.id) : '#/review'} className="button primary"><Play size={16} fill="currentColor" />{summary.started ? 'Продовжити навчання' : 'Почати навчання'}<ArrowRight size={17} /></a><button className="button secondary" onClick={onSession}><Clock3 size={17} />Спланувати сесію</button></div><div className="hero-footnote"><span><Check size={13} />У власному темпі</span><span><Check size={13} />Більше практики</span><span><Check size={13} />Без зайвих мов</span></div></div><div className="hero-visual" aria-label="Від JavaScript до робочого API"><div className="terminal-card"><div className="terminal-bar"><span /><span /><span /><small>твій-майбутній-бекенд.ts</small><Code2 size={14} /></div><pre><span className="code-muted">{'// Кожен крок наближає до результату\n'}</span><span className="code-pink">{'const '}</span><span>{'journey '}</span><span className="code-pink">{'= '}</span>{'{\n'}{'  language: '}<span className="code-lime">{'"TypeScript"'}</span>{',\n  runtime:  '}<span className="code-lime">{'"Node.js"'}</span>{',\n  mindset:  '}<span className="code-lime">{'"understand, then build"'}</span>{'\n};\n\n'}<span className="code-pink">{'await '}</span>{'you.'}<span className="code-lime">{'buildSomething'}</span>{'();'}<span className="cursor">▌</span></pre><div className="terminal-status"><span className="status-dot" />твій наступний крок готовий<ArrowUpRight size={15} /></div></div><div className="floating-badge"><span className="badge-check"><CheckCheck size={20} /></span><div><b>Від знання до навички</b><small>лекція → практика → перевірка</small></div></div><div className="visual-spark spark-one">✳</div><div className="visual-spark spark-two">+</div></div></section>
    <section className="stats-strip" aria-label="Про курс"><div><span className="stat-icon yellow"><Braces size={20} /></span><p><b>{lessons.filter(l => moduleById.get(l.moduleId)?.track === 'core').length} уроків</b><small>від JS/TS до Docker</small></p></div><div><span className="stat-icon mint"><Terminal size={19} /></span><p><b>{coreModules.length} модулів бази</b><small>фокус на роботу</small></p></div><div><span className="stat-icon lavender"><Clock3 size={19} /></span><p><b>{coreHoursMin}–{coreHoursMax} годин</b><small>без зайвого CS-баласту</small></p></div><div><span className="stat-icon peach"><GitBranch size={19} /></span><p><b>React + Node ↔ Go</b><small>підсилення під оффер</small></p></div></section>
    <div className="learning-grid"><section className="map-section"><div className="section-heading"><div><div className="eyebrow muted">КРОК ЗА КРОКОМ</div><h2>Твій роадмап</h2></div><span className="count-pill">{summary.done} / {summary.total} пройдено</span></div><div className="filter-bar"><div className="segmented">{tracks.map(t => <button key={t.id} className={track === t.id ? 'selected' : ''} onClick={() => { setTrack(t.id); setExpanded(modules.find(m => m.track === t.id)?.id ?? null); }}>{t.label}{t.id === 'react' && <span className="tag-tiny">+</span>}</button>)}</div><label className="map-search"><Search size={16} /><input aria-label="Знайти модуль" value={query} onChange={e => setQuery(e.target.value)} placeholder="Знайти тему…" /></label></div><div className="path-label"><span className="status-dot" />{track === 'core' ? 'ОСНОВНИЙ МАРШРУТ' : track === 'react' ? `ДОДАТКОВА ГІЛКА · ${reactModule ? `${reactModule.hours[0]}–${reactModule.hours[1]}` : '18–26'} ГОД` : 'ПІДСИЛЕННЯ ПІД ВАКАНСІЮ'}<span className="path-line" /></div><div className="roadmap-list">{filtered.map(m => <ModuleCard key={m.id} module={m} progress={progress} expanded={expanded === m.id || !!query} onToggle={() => setExpanded(expanded === m.id ? null : m.id)} change={change} />)}{filtered.length === 0 && <p className="empty-inline">Такої теми в цій гілці немає. Спробуй інший запит.</p>}</div></section><aside className="learning-aside"><div className="today-card"><div className="card-eyebrow"><span className="sun-symbol">✳</span> ТРОХИ КОДУ СЬОГОДНІ</div><h3>Знайди свій ритм.</h3><p>Година зосередженої практики — вже хороший крок.</p><div className="small-durations">{([60, 90, 120] as const).map(n => <button className={progress.duration === n ? 'selected' : ''} key={n} onClick={() => change(p => ({ ...p, duration: n }))}>{n} хв</button>)}</div><SessionPlan progress={progress} /><button className="button primary full" onClick={onSession}>Моя сесія<ArrowUpRight size={17} /></button></div><div className="principle-card"><div className="principle-icon"><Lightbulb size={21} /></div><h3>Розуміння росте в практиці.</h3><p>У кожному уроці — коротка лекція, задача для редактора й перевірка результату.</p><div className="ratio-bar"><span /><span /></div><div className="ratio-label"><span>¼ концепт</span><span>¾ практика</span></div></div><div className="branch-note"><GitBranch size={20} /><div><b>Go — твій козир поруч</b><p>Тримай Node.js/NestJS як основний бекенд під вакансії, а Go-сервіс (наприклад, JobParser) підключай як воркер або мікросервіс.</p></div></div></aside></div>
  </div>;
}
function ModuleCard({ module, progress, expanded, onToggle, change }: { module: CourseModule; progress: Progress; expanded: boolean; onToggle: () => void; change: Change }) {
  const group = lessons.filter(l => l.moduleId === module.id); const done = group.filter(l => isComplete(progress, l.id)).length;
  const unlocked = group.some(l => isUnlocked(progress, l)); const active = unlocked && done !== group.length;
  return <article className={`module-card ${active ? 'current' : ''} ${done === group.length && group.length ? 'finished' : ''}`}><div className="module-line-node"><span>{done === group.length && group.length ? <Check size={18} /> : String(module.order).padStart(2, '0')}</span></div><div className="module-top"><div className="module-meta"><span>{module.eyebrow}</span>{active && <span className="active-label"><span className="status-dot" />Доступно</span>}{!unlocked && <LockKeyhole size={13} aria-label="Є передумови" />}</div><div className="module-title-row"><h3><button onClick={onToggle} aria-expanded={expanded}>{module.title}</button></h3><span className="module-progress">{done}/{group.length}</span></div><p className="module-description">{module.description}</p><div className="module-bottom"><span><BookOpen size={13} />{group.length} уроків</span><span><Clock3 size={13} />{module.hours[0]}–{module.hours[1]} год із практикою</span><button className="text-button" onClick={onToggle} aria-expanded={expanded}>{expanded ? 'Згорнути' : 'Уроки'}<ChevronDown size={15} className={expanded ? 'rotated' : ''} /></button></div></div>{expanded && <div className="module-lessons">{group.map((l, i) => <a key={l.id} href={href(l.id)} className={`lesson-row ${isComplete(progress, l.id) ? 'done' : ''}`}><span className="lesson-state">{isComplete(progress, l.id) ? <CircleCheck size={18} /> : isUnlocked(progress, l) ? <Circle size={18} /> : <LockKeyhole size={15} />}</span><span><small>{String(i + 1).padStart(2, '0')}</small>{l.title}</span><small className="lesson-time">{l.lectureMinutes + l.practiceMinutes} хв</small><ArrowUpRight size={15} /></a>)}<details className="module-project"><summary><GraduationCap size={17} />Контрольна робота: {module.project.title}<Plus size={15} /></summary><p>{module.project.brief}</p><ProjectChecklist module={module} progress={progress} change={change} /><small className="muted">Орієнтир: {module.project.hours} год самостійної роботи. Позначки підтверджуєш після власної перевірки.</small></details></div>}</article>;
}
function ProjectChecklist({ module, progress, change }: { module: CourseModule; progress: Progress; change: Change }) {
  const checks = progress.projects[module.id] ?? [];
  return <div className="criteria-list">{module.project.deliverables.map((s, i) => <label key={s}><input type="checkbox" checked={checks.includes(i)} onChange={() => change(p => ({ ...p, projects: { ...p.projects, [module.id]: checks.includes(i) ? checks.filter(n => n !== i) : [...checks, i] } }))} /><span>{s}</span></label>)}</div>;
}
function Catalog({ progress, query, setQuery }: { progress: Progress; query: string; setQuery: (s: string) => void }) {
  const [track, setTrack] = useState<Track | 'all'>('all');
  const filtered = lessons.filter(l => (track === 'all' || moduleById.get(l.moduleId)?.track === track) && `${l.title} ${l.summary} ${l.goals.join(' ')}`.toLocaleLowerCase('uk').includes(query.toLocaleLowerCase('uk')));
  return <div className="page"><PageHeader eyebrow="БІБЛІОТЕКА ЗНАНЬ" title="Кожна тема — наступний крок." text="Усі лекції доступні для перегляду. Практичний маршрут підкаже потрібні передумови." /><div className="catalog-toolbar"><label className="search-field"><Search size={19} /><input value={query} onChange={e => setQuery(e.target.value)} aria-label="Знайти урок" placeholder="Шукати this, індекси, NestJS…" /></label><select aria-label="Гілка курсу" value={track} onChange={e => setTrack(e.target.value as Track | 'all')}><option value="all">Усі гілки</option>{tracks.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></div><div className="result-count">Знайдено {filtered.length} уроків</div><div className="catalog-grid">{filtered.map(l => <a className="catalog-card" href={href(l.id)} key={l.id}><div className="catalog-card-top"><span className="module-chip">{moduleById.get(l.moduleId)?.title}</span>{isComplete(progress, l.id) ? <CircleCheck size={18} className="green" /> : <ArrowUpRight size={17} />}</div><h2>{l.title}</h2><p>{l.summary}</p><div className="catalog-card-foot"><span><BookOpen size={14} />{l.lectureMinutes} хв</span><span><Terminal size={14} />{l.practiceMinutes} хв</span></div></a>)}</div>{!filtered.length && <Empty icon={<Search size={32} />} title="Уроків не знайдено" text="Спробуй коротше слово або вибери всі гілки." />}</div>;
}
function PracticeIndex({ progress }: { progress: Progress }) {
  const [filter, setFilter] = useState<'ready' | 'all' | 'done'>('ready');
  const filtered = lessons.filter(l => filter === 'all' || (filter === 'done' ? isComplete(progress, l.id) : isUnlocked(progress, l) && !isComplete(progress, l.id)));
  return <div className="page"><PageHeader eyebrow="ЗНАННЯ → КОД" title="Твоя майстерня." text="Незалежні задачі, стартові файли та тести. Працюй у своєму редакторі, перевіряй тут." /><div className="segmented practice-filter">{([{ id: 'ready', label: 'Готові до старту' }, { id: 'all', label: 'Усі лабораторні' }, { id: 'done', label: 'Завершені' }] as const).map(f => <button key={f.id} className={filter === f.id ? 'selected' : ''} onClick={() => setFilter(f.id)}>{f.label}</button>)}</div><div className="practice-list">{filtered.map(l => <article className="practice-card" key={l.id}><div className="practice-icon"><FileCode2 size={23} /></div><div><span className="eyebrow muted">{moduleById.get(l.moduleId)?.title}</span><h2><a href={href(l.id, true)}>{l.title}</a></h2><p>{l.task}</p><div className="practice-card-foot"><span><Clock3 size={14} />{l.practiceMinutes} хв · перша практика</span><span>{l.lab.language.toUpperCase()} · тести в комплекті</span></div></div><button className="icon-button download-lab" title="Завантажити лабораторну ZIP" aria-label={`Завантажити лабораторну: ${l.title}`} onClick={() => downloadLab(l)}><ArrowDownToLine size={21} /></button></article>)}</div>{!filtered.length && <Empty icon={<Terminal size={35} />} title={filter === 'done' ? 'Перші результати ще попереду' : 'Час обрати наступний крок'} text="Відкрий карту або переглянь усі лабораторні роботи." action={<a className="button primary" href="#/roadmap">До роадмапу<ArrowRight size={16} /></a>} />}</div>;
}

function LessonView({ lesson, progress, change, practiceOnly, nightSection, notify, onReviewCode, onChatDraft }: { lesson?: Lesson; progress: Progress; change: Change; practiceOnly: boolean; nightSection?: Step; notify: (s: string) => void; onReviewCode: () => void; onChatDraft: (draft: NodeDraft | null) => void }) {
  useEffect(() => {
    const initialStep = nightSection ?? (practiceOnly ? 'practice' : undefined);
    if (!lesson || !initialStep) return;
    change(p => getLessonProgress(p, lesson.id).step === initialStep ? p : updateLesson(p, lesson.id, { step: initialStep }));
  }, [nightSection, lesson?.id, practiceOnly]);
  const [hintCount, setHintCount] = useState(0);
  const [downloadError, setDownloadError] = useState('');
  useEffect(() => { if (!lesson) return; change(p => p.lastLessonId === lesson.id ? p : { ...p, lastLessonId: lesson.id }); }, [lesson?.id]);
  if (!lesson) return <div className="page"><Empty icon={<BookOpen size={34} />} title="Урок не знайдено" text="Можливо, посилання застаріло. Обери тему на карті." action={<a href="#/roadmap" className="button primary">До роадмапу</a>} /></div>;
  const state = getLessonProgress(progress, lesson.id); const step = state.step; const module = moduleById.get(lesson.moduleId)!; const Body = lessonBodies.get(lesson.id);
  const unmet = prerequisitesFor(lesson).filter(id => !isComplete(progress, id)); const completed = isComplete(progress, lesson.id);
  const next = lessons[lessons.findIndex(l => l.id === lesson.id) + 1];
  const move = (value: Step) => { change(p => updateLesson(p, lesson.id, { step: value })); document.getElementById('lesson-content')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const guide = labGuide(lesson);
  const needed = requiredPracticeChecks(lesson);
  const reviewScore = currentCodeReview(state)?.score;
  const reviewPassed = passedCodeReview(state);
  const ready = canComplete(progress, lesson);
  function finish() {
    if (!ready) return;
    change(p => completeLesson(p, lesson!));
    notify('Урок завершено. Наступний крок відкрито, повторення — завтра.');
  }
  const practiceChecklist = <section className="night-criterion">
    <h3><ListChecks size={17} aria-hidden="true" /> Критерії практики · {Math.min(state.checks.length, needed)}/{needed}</h3>
    <div className="criteria-list lesson-criteria">{lesson.criteria.map((criterion, i) => <label key={criterion}>
      <input type="checkbox" checked={state.checks.includes(i)} disabled={completed || !!unmet.length}
        onChange={() => change(p => {
          const current = getLessonProgress(p, lesson.id);
          const checks = current.checks.includes(i) ? current.checks.filter(n => n !== i) : [...current.checks, i];
          return updateLesson(p, lesson.id, {checks});
        })} />
      <span>{criterion}</span>
    </label>)}</div>
    <p className="muted small">Перевір свій код і познач будь-які {needed} виконані критерії.</p>
    {!completed && <p className="muted small">
      Остання оцінка коду · {reviewScore != null ? `${reviewScore}/100` : 'ще немає бала'}. Для завершення потрібно {NODE_REVIEW_PASS}/100.
    </p>}
    {completed ? <p>Урок завершено.</p> : <>
      <button className="button primary" disabled={!ready} onClick={finish}><CheckCheck size={18} />Завершити урок</button>
      {step !== 'check' && !reviewPassed && <button className="button secondary" onClick={() => move('check')}>Перейти до оцінки коду<ArrowRight size={17} /></button>}
      {!ready && <p className="muted small">{unmet.length?'Спочатку заверши попередні уроки.':!state.read?'Познач лекцію прочитаною й виконай критерії практики.':state.checks.length < needed?'Для завершення познач потрібні критерії.':`Отримай від ${NODE_REVIEW_PASS}/100 за код у вкладці «Перевірка».`}</p>}
    </>}
  </section>;
  return <div className="page lesson-page"><a href="#/roadmap" className="back-link"><ArrowLeft size={16} />До роадмапу</a><div className="lesson-heading"><span className="eyebrow"><span className="tiny-line" />{module.title}</span><h1>{lesson.title}</h1><p>{lesson.summary}</p><div className="lesson-meta"><span><BookOpen size={15} />{lesson.lectureMinutes} хв · концепт</span><span><Terminal size={15} />{lesson.practiceMinutes} хв · практика</span>{completed && <span className="completion-tag"><CircleCheck size={15} />Завершено</span>}</div></div>
    {unmet.length > 0 && <div className="prerequisite-note"><LockKeyhole size={19} /><div><b>Для завершення потрібні попередні кроки</b><p>Лекцію та завдання можна переглядати. Перед підтвердженням практики заверши: {unmet.map((id, i) => <span key={id}>{i > 0 && ', '}<a href={href(id)}>{lessonById.get(id)?.title}</a></span>)}.</p></div></div>}
    <div className="lesson-layout"><div className="lesson-main"><div className="lesson-tabs" role="tablist" aria-label="Розділ уроку">{([{ id: 'lecture', title: 'Лекція', icon: BookOpen }, { id: 'practice', title: 'Практика', icon: Terminal }, { id: 'check', title: 'Перевірка', icon: ListChecks }] as const).map(({ id, title, icon: Icon }) => <button key={id} role="tab" id={`tab-${id}`} aria-selected={step === id} aria-controls="lesson-content" className={step === id ? 'selected' : ''} onClick={() => move(id)}><Icon size={17} />{title}{id === 'lecture' && state.read && <Check size={14} />}{id === 'check' && (completed || reviewPassed) && <Check size={14} />}</button>)}</div>
      <section id="lesson-content" className="lesson-content recall-block" role="tabpanel" aria-labelledby={`tab-${step}`} tabIndex={0}>
        {step === 'lecture' && <><div className="learning-goals"><div className="eyebrow"><Sparkles size={15} />ПІСЛЯ УРОКУ ТИ ЗМОЖЕШ</div><ul>{lesson.goals.map(g => <li key={g}><Check size={15} />{g}</li>)}</ul></div><article className="prose"><MDXProvider components={mdxComponents}>{Body ? <Suspense key={lesson.id} fallback={<p role="status">Завантажую лекцію…</p>}><Body /></Suspense> : <p role="alert">Не вдалося завантажити текст уроку. Спробуй оновити сторінку.</p>}</MDXProvider></article>
          {module.track !== 'react' && <section className="lecture-practice" aria-label="Завдання до лекції">
            <h3>Що ти реалізуєш на практиці</h3>
            <p>{lesson.task}</p>
          </section>}
          <div className="source-box"><h3><ExternalLink size={16} />Документація для поглиблення</h3>{lesson.sources.map(s => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title}<ArrowUpRight size={15} /></a>)}</div><button className="button primary" onClick={() => { change(p => updateLesson(p, lesson.id, { read: true, step: 'practice' })); window.scrollTo({ top: 220, behavior: 'smooth' }); }}>Переходжу до практики<ArrowRight size={17} /></button></>}
        {step === 'practice' && <>
          <section className="practice-intro">
            <span className="eyebrow"><Terminal size={16} />ПРАКТИКА · {guide.source}</span>
            <h2>Твоє завдання</h2>
            <p>{lesson.task}</p>
            <button className="button primary" onClick={() => { try { downloadLab(lesson); setDownloadError(''); } catch { setDownloadError('Не вдалося підготувати ZIP. Спробуй завантажити ще раз.'); } }}>
              <Download size={17} />Стартові файли<small>.zip</small>
            </button>
            {downloadError && <p role="alert">{downloadError}</p>}
            <p className="download-note">{guide.ownTests ? 'Напиши щонайменше два власні тести' : 'Готові тести вже є'} у <code>{guide.test}</code>.</p>
          </section>
          <section className="practice-examples">
            <h3><ListChecks size={18} aria-hidden="true" /> Що перевірити</h3>
            <ul>{guide.examples.map(item => <li key={item}>{item}</li>)}</ul>
          </section>
          <h3><Clipboard size={17} aria-hidden="true" /> План роботи</h3>
          <ol className="task-steps">{lesson.steps.map((s, i) => <li key={s}><span>{i + 1}</span>{s}</li>)}</ol>
          <div className="prose practice-workspace">
            <h3><FileCode2 size={17} aria-hidden="true" /> Стартовий код</h3>
            <CodeBlock><code className={'language-' + lesson.lab.language}>{lesson.lab.starter}</code></CodeBlock>
            <h3>Як запустити</h3>
            <p>Розпакуй ZIP і відкрий термінал у папці з <code>package.json</code>. Перевір версію через <code>node --version</code>. Потрібен Node.js 24 або новіший.</p>
            <p>Працюй у <code>{guide.source}</code>. {guide.ownTests
              ? <>У <code>{guide.test}</code> перевір звичайний випадок і межу або помилку. Спочатку запусти тести на заготовці й переконайся, що вони виявили саме очікувану проблему.</>
              : <>Спершу запусти готові тести з <code>{guide.test}</code>. Прочитай першу помилку й порівняй очікуваний результат з отриманим.</>}</p>
            {!!guide.extraFiles.length && <p className="practice-files">Також у ZIP {guide.extraFiles.map(name => <code key={name}>{name}</code>)}</p>}
            {guide.ownTests && <details>
              <summary>Як підключити й перевірити свій код?</summary>
              <p>Імпортуй <code>test</code> з <code>node:test</code>, <code>assert</code> з <code>node:assert/strict</code> та потрібні експорти з <code>{guide.importPath}</code>. {guide.typed
                ? <>У TypeScript залиш розширення <code>.js</code> в імпорті. Команда спершу компілює обидва файли до <code>build/</code>.</>
                : <>У файлі <code>package.json</code> встановлено <code>"type": "module"</code>, тому можна писати <code>import</code> та <code>export</code>.</>}</p>
              <ul>
                <li>Для числа або рядка порівняй результат через <code>assert.equal</code>. Для масиву чи об’єкта використай <code>assert.deepEqual</code>.</li>
                <li>Для синхронної помилки передай функцію в <code>assert.throws</code>, щоб виклик відбувся під час перевірки.</li>
                <li>Для відхиленого промісу виклич <code>await assert.rejects</code> в асинхронному тесті.</li>
              </ul>
            </details>}
            <CodeBlock><code className="language-sh">{guide.commands}</code></CodeBlock>
            <p>{guide.needsInstall && <>Залежності встанови один раз. </>}Після кожної зміни запускай <code>npm test</code>. {guide.ownTests && 'Успіх означає, що пройшли твої тести. Решту правил звір із критеріями.'}</p>
            {lesson.lab.instructions && <div className="lab-instructions">{lesson.lab.instructions}</div>}
          </div>
          <div className="hints-box"><div className="section-heading"><h3><Lightbulb size={18} />Підказки</h3><span>{hintCount}/{lesson.hints.length}</span></div>{lesson.hints.slice(0, hintCount).map((hint, i) => <p key={hint}><b>{i + 1}.</b> {hint}</p>)}{hintCount < lesson.hints.length && <button className="text-button" onClick={() => setHintCount(hintCount + 1)}>Відкрити {hintCount ? 'наступну' : 'першу'} підказку<Plus size={15} /></button>}</div><details className="mistakes"><summary>Типові помилки<ChevronDown size={16} /></summary><ul>{lesson.mistakes.map(m => <li key={m}>{m}</li>)}</ul></details>
        {lesson.lab.refactor && <section className="extension-box">
          <h3>Спрости код і збережи поведінку</h3>
          <p>{lesson.lab.refactor.goal}</p>
          <CodeBlock><code>{lesson.lab.files?.[lesson.lab.refactor.file]}</code></CodeBlock>
        </section>}
        {practiceChecklist}<button className="button secondary" type="button" onClick={onReviewCode}>Запитати Luna про код</button><div className="extension-box"><h3><GitBranch size={18} />Самостійне поглиблення</h3><p>Додаткові задачі для закріплення та портфоліо. Плануй кілька сесій.</p><ol>{lesson.extensions.map(s => <li key={s}>{s}</li>)}</ol></div><button className="button secondary" onClick={() => move('check')}>Відкрити додатковий квіз<ArrowRight size={17} /></button></>}
        <div hidden={step !== 'check'}><div className="check-intro"><span className="eyebrow"><ListChecks size={16} />ЗАКРІПЛЕННЯ</span><h2>Перетвори результат на навичку.</h2><p>Перевір свій код і за бажанням пройди короткий квіз.</p></div>{step === 'check' && practiceChecklist}<CodeReview key={lesson.id} lesson={lesson.id} onChatDraft={onChatDraft}
          onDraft={codeDraftId => change(p => updateLesson(p, lesson.id, { codeDraftId }))}
          onAssessment={(evidence,mode) => change(p => recordCodeReview(p, lesson.id, evidence,mode))} />{step === 'check' && <><QuizCard key={lesson.id} quiz={lesson.quiz} passed={state.quizPassed} onPass={() => change(p => updateLesson(p, lesson.id, { quizPassed: true }))} /><div className="review-questions"><h3>Поясни своїми словами</h3><ul>{lesson.reviewQuestions.map(q => <li key={q}>{q}</li>)}</ul></div>{completed ? <div className="lesson-complete recall-result"><CircleCheck size={27} /><div><h3>Цей крок пройдено.</h3><p>Повертайся до практики та розбору, коли знадобиться.</p></div>{next && <a className="button primary" href={href(next.id)}>Далі<ArrowRight size={16} /></a>}</div> : null}</>}</div>
      </section></div><aside className="lesson-aside"><div className="lesson-outline"><div className="eyebrow muted">ТВІЙ КРОК</div><h3>Зрозумій → застосуй</h3>{([{ id: 'lecture', title: 'Лекція', detail: `${lesson.lectureMinutes} хв`, done: state.read }, { id: 'practice', title: 'Практика', detail: `${lesson.practiceMinutes} хв`, done: state.checks.length >= needed }, { id: 'check', title: 'Перевірка', detail: `від ${NODE_REVIEW_PASS}/100 за код`, done: completed || reviewPassed }] as const).map((s, i) => <button key={s.id} className={step === s.id ? 'active' : ''} onClick={() => move(s.id)}><span>{s.done ? <Check size={14} /> : i + 1}</span><div><b>{s.title}</b><small>{s.detail}</small></div><ChevronRight size={15} /></button>)}</div><label className="notes-label"><span><FileCode2 size={17} />Мої нотатки</span><textarea value={state.notes} maxLength={20000} onChange={e => change(p => updateLesson(p, lesson.id, { notes: e.target.value }))} placeholder="Що стало зрозумілим? Що ще варто перевірити?" rows={7} /><small>Зберігаються автоматично в цьому браузері.</small></label><div className="quiet-note"><ShieldCheck size={18} /><p>Помилка — матеріал для наступної спроби. Користуйся підказками й повертайся до прикладів.</p></div></aside></div>
  </div>;
}

function LunaWarmup({progress, change, priority}: {progress:Progress; change:Change; priority?:string[]}) {
  const [dismissed,setDismissed]=useState(false);
  const [answered,setAnswered]=useState<Lesson>();
  const lesson=answered??plannedReviews(progress,new Date(),priority).warmup;
  if (dismissed || !lesson) return null;
  function submit(ok:boolean) {
    if (answered || !lesson) return;
    setAnswered(lesson);
    change(p=>finishWarmup(p,lesson.id,ok));
  }
  return <section className="page luna-warmup" aria-label="Розминка від Luna">
    <div className="section-heading">
      <div><span className="eyebrow">Luna · варто повторити</span><h2>{lesson.title}</h2></div>
      <button type="button" className="text-button" onClick={()=>setDismissed(true)}>{answered?'До уроку':'Пропустити'}<ArrowRight size={16}/></button>
    </div>
    <QuizCard key={lesson.id} quiz={lesson.quiz} passed={false} onPass={()=>submit(true)} onMiss={()=>submit(false)} />
  </section>;
}

function QuizCard({ quiz, passed, onPass, onMiss }: { quiz: Quiz; passed: boolean; onPass: () => void; onMiss?: () => void }) {
  const [choice, setChoice] = useState<number | null>(null); const [input, setInput] = useState('');
  const [order, setOrder] = useState(quiz.kind === 'order' ? quiz.items.map(x => x.id) : []);
  const [result, setResult] = useState<boolean | null>(null);
  function check() { if (quiz.kind==='input'&&!input.trim()) return; const correct = quiz.kind === 'choice' ? choice === quiz.answer : quiz.kind === 'input' ? quiz.accepted.some(a => a.trim().toLowerCase().replace(/\s+/g, ' ') === input.trim().toLowerCase().replace(/\s+/g, ' ')) : JSON.stringify(order) === JSON.stringify(quiz.answer); setResult(correct); if (correct) onPass(); else onMiss?.(); }
  return <div className="quiz-card"><div className="section-heading"><span className="eyebrow"><Braces size={16} />МІКРОПЕРЕВІРКА</span>{passed && <span className="completion-tag"><Check size={14} />Зараховано</span>}</div><h3>{quiz.question}</h3>{'code' in quiz && quiz.code && <CodeBlock><code>{quiz.code}</code></CodeBlock>}{quiz.kind === 'choice' && <fieldset className="quiz-options"><legend className="sr-only">Вибери відповідь</legend>{quiz.options.map((option, i) => <label className={choice === i ? 'chosen' : ''} key={option}><input type="radio" name={onMiss?'warmup-choice':'quiz-choice'} checked={choice === i} onChange={() => { setChoice(i); setResult(null); }} /><span>{option}</span></label>)}</fieldset>}{quiz.kind === 'input' && <label className="quiz-input">Твоя відповідь<input value={input} onChange={e => { setInput(e.target.value); setResult(null); }} onKeyDown={e => { if (e.key === 'Enter') check(); }} autoComplete="off" /></label>}{quiz.kind === 'order' && <ol className="order-options">{order.map((id, index) => <li key={id}><span>{index + 1}</span><p>{quiz.items.find(i => i.id === id)?.text}</p><button className="icon-button" disabled={index === 0} aria-label={`Перемістити вгору: ${quiz.items.find(i => i.id === id)?.text}`} onClick={() => { const next = [...order]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; setOrder(next); setResult(null); }}><ArrowUp size={16} /></button><button className="icon-button" disabled={index === order.length - 1} aria-label={`Перемістити вниз: ${quiz.items.find(i => i.id === id)?.text}`} onClick={() => { const next = [...order]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; setOrder(next); setResult(null); }}><ArrowDown size={16} /></button></li>)}</ol>}<button className="button secondary" disabled={quiz.kind === 'choice' ? choice === null : quiz.kind === 'input' ? !input.trim() : false} onClick={check}>Перевірити<ArrowRight size={15} /></button>{result !== null && <div className={`quiz-feedback ${result ? 'correct' : 'incorrect'}`} role="status"><b>{result ? 'Так, усе правильно.' : 'Спробуй ще раз.'}</b><p>{result ? quiz.explanation : 'Повернися до прикладу в лекції та простеж за кожним кроком. Після правильної відповіді з’явиться пояснення.'}</p></div>}</div>;
}

function Review({ progress, change }: { progress: Progress; change: Change }) {
  const due = dueReviews(progress); const completed = lessons.filter(l => isComplete(progress, l.id));
  const [activeId, setActiveId] = useState<string | null>(null); const [revealed, setRevealed] = useState(false);
  const active = lessonById.get(activeId ?? due[0]?.id ?? '');
  return <div className="page"><PageHeader eyebrow="ЗНАННЯ ЗАЛИШАЮТЬСЯ З ТОБОЮ" title="Пригадай. Поясни. Закріпи." text="Після завершення уроку перше повторення заплановано на завтра. Далі інтервал росте разом із впевненістю." /><div className="review-summary"><div><RotateCcw size={23} /><b>{due.length}</b><span>на часі</span></div><div><CircleCheck size={23} /><b>{completed.length}</b><span>тем у пам’яті</span></div></div>{active ? <div className="review-layout"><div className="review-flashcard"><span className="eyebrow">АКТИВНЕ ПРИГАДУВАННЯ</span><h2>{active.title}</h2><h3>{active.quiz.question}</h3>{'code' in active.quiz && active.quiz.code && <CodeBlock><code>{active.quiz.code}</code></CodeBlock>}<p className="muted">Сформулюй відповідь до відкриття пояснення.</p>{!revealed ? <button className="button primary" onClick={() => setRevealed(true)}>Звірити відповідь<ChevronDown size={16} /></button> : <><div className="revealed-answer"><b>{active.quiz.kind === 'choice' ? active.quiz.options[active.quiz.answer] : active.quiz.kind === 'input' ? active.quiz.accepted[0] : active.quiz.answer.map(id => active.quiz.kind === 'order' ? active.quiz.items.find(i => i.id === id)?.text : '').join(' → ')}</b><p>{active.quiz.explanation}</p></div><ul>{active.reviewQuestions.map(q => <li key={q}>{q}</li>)}</ul><div className="button-row"><button className="button secondary" onClick={() => { change(p => reviewLesson(p, active.id, false)); setActiveId(null); setRevealed(false); }}>Потрібно повторити</button><button className="button primary" onClick={() => { change(p => reviewLesson(p, active.id, true)); setActiveId(null); setRevealed(false); }}>Пам’ятаю<Check size={16} /></button></div></>}<a className="text-button" href={href(active.id)}>Повернутися до лекції<ArrowUpRight size={15} /></a></div><aside className="review-queue"><h3>Черга повторення</h3>{due.map(l => <button className={active.id === l.id ? 'selected' : ''} key={l.id} onClick={() => { setActiveId(l.id); setRevealed(false); }}><RotateCcw size={15} />{l.title}<ChevronRight size={14} /></button>)}</aside></div> : <Empty icon={<Sparkles size={35} />} title={completed.length ? 'На сьогодні все пригадано.' : 'Пам’ять починається з першого кроку.'} text={completed.length ? 'Продовжуй маршрут або самостійно повтори будь-яку завершену тему нижче.' : 'Заверши урок із практикою — і він з’явиться тут для повторення.'} action={<a className="button primary" href="#/roadmap">Продовжити шлях<ArrowRight size={16} /></a>} />}{completed.length > 0 && <section className="completed-review"><h2>Повторити будь-коли</h2><div className="catalog-grid">{completed.map(l => <button className="review-topic" key={l.id} onClick={() => { setActiveId(l.id); setRevealed(false); window.scrollTo({ top: 180, behavior: 'smooth' }); }}><span>{l.title}</span><small>Наступне: {new Date(getLessonProgress(progress, l.id).nextReviewAt!).toLocaleDateString('uk-UA')}</small><RotateCcw size={16} /></button>)}</div></section>}</div>;
}
function ProgressPage({ progress, change, onExport, onImport }: { progress: Progress; change: Change; onExport: () => void; onImport: () => void }) {
  const summary = progressSummary(progress);
  const dates = Array.from({ length: 35 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 34 + i); return d; });
  const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  const counts = new Map<string, number>(); progress.activity.forEach(a => { const key = dayKey(new Date(a.date)); counts.set(key, (counts.get(key) ?? 0) + 1); });
  return <div className="page"><PageHeader eyebrow="КОЖЕН КРОК МАЄ ЗНАЧЕННЯ" title="Твій прогрес — у твоєму темпі." text="Завершені уроки, повторення й самостійні роботи. Повертайся тоді, коли маєш час." /><div className="progress-overview"><div className="progress-ring" style={{ '--progress': `${summary.percent}%` } as React.CSSProperties}><div><b>{summary.percent}%</b><span>основного шляху</span></div></div><div><h2>{summary.done} із {summary.total} уроків завершено</h2><p>{summary.projects} контрольних робіт підтверджено · {progress.activity.filter(a => a.kind === 'review').length} повторень</p><div className="button-row"><button className="button primary" onClick={onExport}><Download size={16} />Експорт прогресу</button><button className="button secondary" onClick={onImport}><Upload size={16} />Імпорт із файлу</button></div><p className="small muted">Локальне збереження належить цьому браузеру. Файл містить також нотатки та місце зупинки.</p></div></div><section className="activity-panel"><div className="section-heading"><div><span className="eyebrow muted">ОСТАННІ 35 ДНІВ</span><h2>Твої маленькі перемоги</h2></div><Flame size={23} /></div><div className="activity-days">{dates.map(d => { const count = counts.get(dayKey(d)) ?? 0; return <div key={dayKey(d)} className={`activity-day level-${Math.min(count, 3)}`} tabIndex={0} title={`${d.toLocaleDateString('uk-UA')}: ${count} завершень або повторень`} aria-label={`${d.toLocaleDateString('uk-UA')}: ${count} завершень або повторень`}><span>{d.getDate()}</span></div>; })}</div><p className="small muted">Активність відображає підтверджені завершення та повторення. Дні перерви залишають твій поступ із тобою.</p></section><section className="module-progress-list"><h2>Модулі й контрольні роботи</h2>{modules.map(m => { const group = lessons.filter(l => l.moduleId === m.id); const done = group.filter(l => isComplete(progress, l.id)).length; return <details key={m.id} className="module-progress-detail"><summary><span className="module-number">{String(m.order).padStart(2, '0')}</span><span><b>{m.title}</b><small>{done}/{group.length} уроків · {progress.projects[m.id]?.length ?? 0}/{m.project.deliverables.length} критеріїв роботи</small></span><div className="detail-meter"><span style={{ width: `${group.length ? done / group.length * 100 : 0}%` }} /></div><ChevronDown size={17} /></summary><div className="project-detail"><h3>{m.project.title}</h3><p>{m.project.brief}</p><ProjectChecklist module={m} progress={progress} change={change} /><div className="project-lesson-links">{group.map(l => <a key={l.id} href={href(l.id)}>{isComplete(progress, l.id) ? <Check size={14} /> : <ChevronRight size={14} />}{l.title}</a>)}</div></div></details>; })}</section></div>;
}
function PageHeader({ eyebrow, title, text }: { eyebrow: string; title: string; text: string }) { return <header className="page-header"><div className="eyebrow"><span className="tiny-line" />{eyebrow}</div><h1>{title}</h1><p>{text}</p></header>; }
function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) { return <div className="empty-state"><div className="empty-icon">{icon}</div><h2>{title}</h2><p>{text}</p>{action}</div>; }
