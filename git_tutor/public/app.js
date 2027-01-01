import {tutorChat,tutorExcerpt} from './luna-chat.js';
import {addRecallIcon, watchRecallMotion} from '/recall-interface/design.mjs';

watchRecallMotion();
for (const element of document.querySelectorAll('[data-icon]')) addRecallIcon(element, element.dataset.icon);
const get = id => document.getElementById(id);
const editor = get('editor'), prompt = get('command'), drawer = get('drawer');
const resetDialog = get('reset-dialog');
const fragment = location.hash.slice(1);
if (/^[a-f0-9]{48}$/.test(fragment)) {
  sessionStorage.setItem('git-tutor-token', fragment);
  history.replaceState(null, '', '/');
}
const token = sessionStorage.getItem('git-tutor-token') || '';
let view = null, currentFile = '', dirty = false, busy = false, historyIndex = null, drawerTab = 'course';

const narrow = matchMedia('(max-width: 880px)');
let workspaceTab = 'terminal';
const workspaceTabs = ['terminal', 'files'];
get('mission-details').onclick = () => {
  const details = get('full-mission');
  details.hidden = !details.hidden;
  get('mission-details').setAttribute('aria-expanded', String(!details.hidden));
};

function showWorkspace(tab = workspaceTab) {
  workspaceTab = tab;
  get('workspace-tabs').hidden = !narrow.matches;
  for (const name of workspaceTabs) {
    const button = get(name + '-tab');
    const panel = get(name + '-panel');
    button.tabIndex = name === tab ? 0 : -1;
    button.setAttribute('aria-selected', String(name === tab));
    panel.hidden = narrow.matches && name !== tab;
    if (narrow.matches) {
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', button.id);
    } else {
      panel.removeAttribute('role');
      panel.setAttribute('aria-labelledby', name === 'terminal' ? 'shell-title' : 'editor-title');
    }
  }
}
for (const name of workspaceTabs) get(name + '-tab').onclick = () => showWorkspace(name);
get('workspace-tabs').addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  showWorkspace(event.key === 'Home' ? 'terminal' : event.key === 'End' ? 'files' :
    workspaceTab === 'files' ? 'terminal' : 'files');
  get(workspaceTab + '-tab').focus();
});
narrow.addEventListener('change', () => {
  const active = document.activeElement;
  if (narrow.matches && active?.closest('#files-panel')) showWorkspace('files');
  else if (narrow.matches && active?.closest('#terminal-panel')) showWorkspace('terminal');
  else showWorkspace();
  if (!narrow.matches && active?.closest('#workspace-tabs')) {
    (workspaceTab === 'terminal' ? prompt : editor.hidden ? get('editor-title') : editor).focus();
  }
});
showWorkspace();

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function message(text = '', error = false) {
  const box = get('notice');
  box.textContent = text;
  box.hidden = !text;
  box.dataset.tone = error ? 'error' : 'info';
}

async function api(input) {
  const response = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Git-Tutor-Token': token },
    body: JSON.stringify(input),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}

function controls() {
  const inactive = !view || busy;
  prompt.disabled = inactive;
  get('run').disabled = inactive;
  get('hint').disabled = inactive || !view.hintAvailable;
  get('check').disabled = inactive || view.pending;
  get('reset').disabled = inactive;
  get('save').disabled = inactive || view.pending || !dirty;
  get('next').disabled = inactive || view.pending;
  get('colleague').disabled = inactive || view.pending;
  editor.readOnly = inactive || view.pending;
}

function fileStatus() {
  get('file-status').textContent = currentFile ? currentFile + (dirty ? ' · незбережені зміни' : ' · збережено') : '';
}

function drawFiles() {
  const files = view.files.filter(file => file.text !== null);
  if (!files.some(file => file.name === currentFile)) {
    currentFile = files[0]?.name || '';
    dirty = false;
  }
  get('tabs').replaceChildren(...files.map(file => {
    const button = node('button', file.name);
    button.type = 'button';
    button.dataset.file = file.name;
    addRecallIcon(button, 'files');
    button.setAttribute('aria-pressed', String(file.name === currentFile));
    return button;
  }));
  editor.hidden = !currentFile;
  get('empty-files').hidden = !!currentFile;
  if (!dirty) editor.value = files.find(file => file.name === currentFile)?.text || '';
  fileStatus();
}

function drawTerminal() {
  const rows = view.terminal.map(({ command, output, failed }) => {
    const row = node('div', undefined, 'console-row' + (failed ? ' failed' : ''));
    row.append(node('p', '❯ ' + command, 'command'));
    if (output) row.append(node('pre', output));
    return row;
  });
  const terminal = get('terminal');
  terminal.replaceChildren(...(rows.length ? rows : [node('p', 'Введи Git-команду й натисни Enter.', 'quiet')]));
  terminal.scrollTop = terminal.scrollHeight;
  prompt.placeholder = view.pending ? 'y / n / q / ?' : 'git status -sb';
  prompt.setAttribute('aria-label', view.pending ? 'Відповідь для фрагмента' : 'Git-команда');
  get('operation').textContent = view.pending ? 'Вибір фрагмента' :
    view.state.operation === 'merge' ? 'Merge триває' : view.state.operation === 'rebase' ? 'Rebase триває' : '';
}

function drawRepo() {
  const { state } = view;
  const parts = state.repo ? [
    node('span', state.branch === '(detached)' ? 'detached HEAD' : state.branch || 'HEAD', 'status-branch'),
    node('span', 'staged ' + state.index.length),
    node('span', 'modified ' + state.working.length),
    node('span', 'untracked ' + state.untracked.length),
    ...(state.conflicts.length ? [node('span', 'конфлікти ' + state.conflicts.length, 'status-conflict')] : []),
    ...(state.upstream ? [node('span', '↑ ' + state.upstream)] : []),
  ] : [node('span', 'Робоча папка без репозиторію')];
  addRecallIcon(parts[0], state.repo ? 'git' : 'files');
  get('repo-status').replaceChildren(...parts);
}

let practiceIds = [];
function nextMission() {
  const course = view.chapters.flatMap(chapter => chapter.items);
  const i = course.findIndex(item => item.id === view.mission.id);
  return course[i + 1] ?? null;
}

const chatTab=drawer.querySelector('[data-drawer-tab="luna"]');
const luna = tutorChat(() => {
  const last = view.terminal.at(-1);
  const failed = view.checks.filter(check=>!check.done).map(check=>check.label);
  return {
    id: view.mission.id,
    text: [view.mission.title,view.mission.description,...(view.mission.goals||[])].join('\n'),
    work: [
      'Branch: ' + view.state.branch + (view.state.operation ? ' · ' + view.state.operation : ''),
      prompt.value && 'Not executed yet: ' + tutorExcerpt(prompt.value, 300, prompt.selectionStart),
      currentFile && 'Open file ' + tutorExcerpt(currentFile, 120) + (dirty ? ' (unsaved)' : '') + ':\n' +
        tutorExcerpt(editor.value, 1850, editor.selectionStart),
      last && 'Previous terminal command: ' + tutorExcerpt(last.command, 230) +
        (last.failed ? ' (failed)' : '') + '\n' + tutorExcerpt(last.output, 600),
      failed.length && 'Pending in saved state: ' + tutorExcerpt(failed.join(' · '), 300),
    ].filter(Boolean).join('\n'),
  };
},(identity,paint)=>paint(chatTab,identity));
chatTab.hidden = !luna;

function drawMenu() {
  if (!view || !drawer.open) return;
  const content = get('drawer-content');
  for (const button of drawer.querySelectorAll('[data-drawer-tab]')) button.setAttribute('aria-pressed', String(button.dataset.drawerTab === drawerTab));
  if (drawerTab === 'luna' && luna) {
    luna.refresh();
    if (content.firstChild !== luna.root) content.replaceChildren(luna.root);
    return;
  }
  if (drawerTab === 'manual') {
    content.replaceChildren(...view.manual.map(([command, description]) => {
      const section = node('article');
      section.append(node('code', command), node('p', description));
      return section;
    }));
    return;
  }
  const items = view.chapters.flatMap(chapter=>chapter.items);
  const suggested = practiceIds.map(id=>items.find(item=>item.id===id)).find(item=>item&&item.id!==view.mission.id);
  content.replaceChildren(...view.chapters.flatMap(({ title, items }) => [
    node('h3', title),
    ...items.map(item => {
      const button = node('button', (item.complete ? '✓ ' : '') + item.title, 'lesson');
      button.type = 'button';
      button.dataset.mission = item.id;
      if (item.id === view.mission.id) button.setAttribute('aria-current', 'step');
      return button;
    }),
  ]));
  if(suggested){
    const button=node('button',suggested.title,'lesson');
    button.type='button';
    button.dataset.mission=suggested.id;
    content.prepend(node('h3','Luna радить повторити'),button);
  }
}

function criteria(checks, announceState = false) {
  return checks.map(check => {
    const row = node('li');
    const caption = check.done ? 'Виконано' : 'Ще потрібно';
    row.dataset.state = check.done ? 'done' : 'pending';
    addRecallIcon(row, check.done ? 'check' : 'pending');
    row.append(node('span', announceState ? caption + ' · ' + check.label : check.label));
    return row;
  });
}

function showCheck(data, reveal = true) {
  const result = get('check-result');
  result.dataset.outcome = data.done ? 'passed' : 'retry';
  get('check-status').textContent = data.done ? 'Вправу виконано' : 'Ще є незавершені критерії';
  get('check-breakdown').replaceChildren(...criteria(data.checks, true));
  result.hidden = false;
  if (reveal) result.scrollIntoView({ block: 'nearest' });
}

function draw() {
  const chapter = view.chapters.find(group => group.items.some(item => item.id === view.mission.id));
  // The Recall dashboard counts the optional exercises too.
  const exercises = view.chapters.flatMap(group => group.items);
  const completed = exercises.filter(item => item.complete).length;
  get('course-progress').max = exercises.length;
  get('course-progress').value = completed;
  get('progress').textContent = completed + ' / ' + exercises.length + ' вправ';
  get('progress').title = 'Усі вправи, включно з додатковими';
  get('chapter').textContent = chapter.title;
  get('mission-title').textContent = view.mission.title;
  get('short-task').textContent = view.mission.shortTask || view.mission.title;
  get('description').textContent = view.mission.description;
  get('checks').replaceChildren(...criteria(view.checks));
  get('hints').replaceChildren(...view.hints.map(text => node('li', text)));
  get('hints').hidden = !view.hints.length;
  get('colleague').hidden = !view.colleagueAvailable;
  const next = nextMission();
  get('next').hidden = get('check-result').hidden || !view.done || !next;
  get('next').textContent = view.mission.id === 'final-remote' ? 'Додаткова вправа →' : 'Далі →';
  drawFiles();
  drawTerminal();
  drawRepo();
  drawMenu();
  controls();
}

function load(data) {
  const changed = view?.mission.id !== data.mission.id;
  view = data;
  if (changed) {
    currentFile = '';
    dirty = false;
    historyIndex = null;
    prompt.value = '';
    get('full-mission').hidden = true;
    get('mission-details').setAttribute('aria-expanded', 'false');
    get('check-result').hidden = true;
  }
  if (changed && data.done) showCheck(data, false);
  draw();
}

async function flushEditor() {
  if (!dirty) return;
  const data = await api({ type: 'save', file: currentFile, text: editor.value });
  dirty = false;
  load(data);
}

// Recall waits for the current operation and the editor draft before closing.
globalThis.recallSaveTutor=async()=>{
  while(busy)await new Promise(resolve=>setTimeout(resolve,40));
  await flushEditor();
  return true;
};
async function perform(input, { save = true, focus = false, after } = {}) {
  if (busy) return;
  busy = true;
  controls();
  try {
    if (save) await flushEditor();
    const data = input ? await api(input) : view;
    if (input?.type === 'reset') { dirty = false; currentFile = ''; }
    if(input?.type==='state'||input?.type==='check'){
      practiceIds=await window.recallTutorChat?.practice?.().catch(()=>[])??[];
    }
    if (data) load(data);
    if (input?.type === 'reset') {
      get('check-result').hidden = true;
      get('next').hidden = true;
    }
    if (input?.type === 'check') {
      showCheck(data);
      get('next').hidden = !data.done || !nextMission();
    }
    message(data?.tip || data?.warning);
    if (after) after();
  } catch (error) {
    const explanation = error instanceof Error ? error.message : 'Дію не виконано.';
    if (input?.type === 'check') {
      const result = get('check-result');
      result.dataset.outcome = 'retry';
      get('check-status').textContent = explanation;
      get('check-breakdown').replaceChildren();
      get('next').hidden = true;
      result.hidden = false;
      result.scrollIntoView({ block: 'nearest' });
    } else message(explanation, true);
  } finally {
    busy = false;
    controls();
    if (focus) {
      showWorkspace('terminal');
      prompt.focus({ preventScroll: true });
    }
  }
}

get('brand').addEventListener('click', event => { event.preventDefault(); showWorkspace('terminal'); prompt.focus(); });
get('command-form').addEventListener('submit', event => {
  event.preventDefault();
  const command = prompt.value.trim();
  if (!command || busy) return;
  prompt.value = '';
  historyIndex = null;
  void perform({ type: 'run', command }, { focus: true });
});
prompt.addEventListener('keydown', event => {
  if (!view || view.pending || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
  const history = view.terminal.map(entry => entry.command).filter(command => /^git\s/i.test(command));
  if (!history.length) return;
  event.preventDefault();
  historyIndex = Math.min(history.length, Math.max(0, (historyIndex ?? history.length) + (event.key === 'ArrowUp' ? -1 : 1)));
  prompt.value = history[historyIndex] ?? '';
});

editor.addEventListener('input', () => { dirty = true; fileStatus(); controls(); });
get('save').onclick = () => void perform(null);
get('tabs').addEventListener('click', event => {
  const file = event.target.closest('[data-file]')?.dataset.file;
  if (file && file !== currentFile) void perform(null, {
    after: () => { currentFile = file; drawFiles(); editor.focus(); },
  });
});
get('hint').onclick = () => void perform({ type: 'hint' });
get('check').onclick = () => void perform({ type: 'check' });
get('colleague').onclick = () => void perform({ type: 'colleague' }, { focus: true });
get('next').onclick = () => {
  const next = nextMission();
  if (next) void perform({ type: 'select', id: next.id }, { focus: true });
};
get('reset').onclick = () => { resetDialog.returnValue = ''; resetDialog.showModal(); };
resetDialog.addEventListener('close', () => {
  if (resetDialog.returnValue === 'reset') void perform({ type: 'reset' }, { save: false, focus: true });
});

function toggleMenu() {
  if (drawer.open) drawer.close();
  else { drawer.showModal(); drawMenu(); }
}
get('menu').onclick = toggleMenu;
drawer.querySelector('[data-close-drawer]').onclick = () => drawer.close();
drawer.addEventListener('click', event => {
  const tab = event.target.closest('[data-drawer-tab]')?.dataset.drawerTab;
  const id = event.target.closest('[data-mission]')?.dataset.mission;
  if (tab) { drawerTab = tab; drawMenu(); }
  if (id && !busy) {
    drawer.close();
    void perform({ type: 'select', id }, { focus: true });
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'F2' && !resetDialog.open) { event.preventDefault(); toggleMenu(); }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && view && !drawer.open && !resetDialog.open) {
    event.preventDefault();
    if (dirty && !view.pending) void perform(null);
  }
});

void perform({ type: 'state' }, { focus: true });
