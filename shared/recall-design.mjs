const paths = {
  today: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 15h3"/>',
  courses: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  progress: '<path d="M4 4v16h16M9 16v-3m5 3V9m5 7V5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/><circle cx="12" cy="12" r="7"/>',
  postgresql: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  english: '<path d="M4 4h16v12H9l-5 4V4Z M8 8h8m-8 4h5"/>',
  nodejs: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm-2 7-3 3 3 3m4-6 3 3-3 3"/>',
  git: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10M6 15c0-5 12-1 12-6"/>',
  vim: '<path d="m3 5 9 15 9-15M7 5l5 9 5-9"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3m6 0h4"/>',
  task: '<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="8" y="2" width="8" height="5" rx="1"/><path d="M9 12h6m-6 4h6"/>',
  hint: '<path d="M9 18h6m-5 4h4M8 13a6 6 0 1 1 8 0c-1 1-1 2-1 3H9c0-1 0-2-1-3Z"/>',
  check: '<path d="M20 11a8 8 0 1 1-5-6m-6 7 3 3 8-9"/>',
  pending: '<circle cx="12" cy="12" r="8"/><path d="M10 12h4"/>',
  files: '<path d="M3 7V5h7l2 2h9v13H3V7Z M3 9h18"/>',
  book: '<path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14"/>',
  history: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2"/>',
  listen: '<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h4v6H5a1 1 0 0 1-1-1Zm16 0h-4v6h3a1 1 0 0 0 1-1Z"/>',
  speak: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6"/>',
  write: '<path d="m15 4 5 5M4 20l1-5L17 3l4 4L9 19l-5 1Z"/>',
  motion: '<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8ZM3 4h4M2 8h3m14 11h3"/>',
};

export function recallIcon(name) {
  const shape = Object.hasOwn(paths, name) ? paths[name] : paths.task;
  return '<svg class="recall-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + shape + '</svg>';
}

export function setRecallMotion(enabled) {
  const next = enabled ? 'on' : 'off';
  if (document.documentElement.dataset.recallMotion === next) return;
  document.documentElement.dataset.recallMotion = next;
  if (!enabled) document.dispatchEvent(new Event('recall-motion-stop'));
}

// Desktop course windows can receive a live update before the initial read resolves.
export function bindRecallAppearance() {
  const bridge = window.recallAppearance;
  if (!bridge?.motion) return;
  let updated = false;
  bridge.onMotion(enabled => {
    updated = true;
    setRecallMotion(enabled);
  });
  void bridge.motion().then(value => {
    if (!updated) setRecallMotion(value.enabled);
  }).catch(() => {});
}

export function watchRecallMotion() {
  let version = 0;
  const refresh = async () => {
    const request = ++version;
    try {
      const response = await fetch('/recall-interface/motion', { cache: 'no-store' });
      const value = response.ok ? await response.json() : {};
      if (request === version) setRecallMotion(value.enabled === true);
    } catch { /* The course remains usable without the preference. */ }
  };
  window.recallAppearance?.onMotion(enabled => {
    version++;
    setRecallMotion(enabled);
  });
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
  void refresh();
}

export function addRecallIcon(element, name) {
  if (element && !element.firstElementChild?.classList.contains('recall-icon'))
    element.insertAdjacentHTML('afterbegin', recallIcon(name));
}
