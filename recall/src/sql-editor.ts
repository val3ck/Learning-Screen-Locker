// Keep one number per logical line. Hidden CSS text in each row wraps at the
// textarea's content width, including after a resize or a scrollbar appearing.
export function bindSqlGutter(editor: HTMLTextAreaElement, gutter: HTMLElement) {
  const syncScroll = () => { gutter.scrollTop = editor.scrollTop; };
  const updateRows = () => {
    const lines = editor.value.split('\n');
    while (gutter.childElementCount > lines.length) gutter.lastElementChild!.remove();
    lines.forEach((line, index) => {
      let row = gutter.children[index] as HTMLElement | undefined;
      if (!row) {
        row = document.createElement('span');
        const number = document.createElement('b');
        number.textContent = String(index + 1);
        row.append(number);
        gutter.append(row);
      }
      if (row.dataset.line !== line) row.dataset.line = line;
    });
    syncScroll();
  };
  const observer = new ResizeObserver(([entry]) => {
    gutter.style.setProperty('--sql-content-width', entry.contentRect.width + 'px');
    syncScroll();
  });
  observer.observe(editor);
  editor.addEventListener('input', updateRows);
  editor.addEventListener('scroll', syncScroll);
  updateRows();
  return () => {
    observer.disconnect();
    editor.removeEventListener('input', updateRows);
    editor.removeEventListener('scroll', syncScroll);
  };
}
