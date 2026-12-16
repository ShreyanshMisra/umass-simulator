import './todo-checklist.css';
import { TODO_ITEMS, TodoState, type TodoId, type TodoItemDef } from './todo-state';

export { TODO_ITEMS, TodoState, type TodoId, type TodoItemDef };

const DONE_STORAGE_KEY = 'umass-things-to-do';
const COLLAPSED_STORAGE_KEY = 'umass-todo-collapsed';
const AUTO_COLLAPSE_MS = 12000;

function loadDoneIds(): TodoId[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(DONE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is TodoId => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveDoneIds(ids: readonly TodoId[]) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(DONE_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage restriction in private mode or headless runs.
  }
}

function loadCollapsedPref(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveCollapsedPref(collapsed: boolean) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    // Ignore storage restriction.
  }
}

export interface TodoChecklistOptions {
  initialDone?: Iterable<TodoId>;
  onTravel: (targetId: string) => void;
}

/**
 * Compact 2000s beveled "Things to Do" checklist corner widget.
 * Visible on first spawn for new players and auto-collapses into a lightweight chip.
 */
export function createTodoChecklist(container: HTMLElement, { initialDone = [], onTravel }: TodoChecklistOptions) {
  const state = new TodoState([...loadDoneIds(), ...initialDone]);
  const touch = matchMedia('(pointer: coarse)').matches;

  const root = document.createElement('aside');
  root.className = 'todo-widget';
  root.setAttribute('aria-label', 'Things to Do checklist');
  root.hidden = true;

  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'todo-chip';
  chip.title = touch ? 'Open Things to Do checklist' : 'Toggle Things to Do checklist [L]';
  chip.setAttribute('aria-expanded', 'false');

  const card = document.createElement('div');
  card.className = 'todo-card';
  card.hidden = true;

  const header = document.createElement('header');
  header.className = 'todo-header';
  const title = document.createElement('strong');
  const collapseBtn = document.createElement('button');
  collapseBtn.type = 'button';
  collapseBtn.className = 'todo-collapse';
  collapseBtn.textContent = '–';
  collapseBtn.title = 'Collapse checklist';
  collapseBtn.setAttribute('aria-label', 'Collapse Things to Do');
  header.append(title, collapseBtn);

  const list = document.createElement('div');
  list.className = 'todo-list';

  const rowMap = new Map<TodoId, { button: HTMLButtonElement; check: HTMLElement }>();
  for (const item of TODO_ITEMS) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'todo-item';
    row.dataset.todoId = item.id;
    row.title = `Fast travel to ${item.spot}`;

    const check = document.createElement('span');
    check.className = 'todo-check';
    check.setAttribute('aria-hidden', 'true');

    const copy = document.createElement('span');
    copy.className = 'todo-copy';
    const itemTitle = document.createElement('b');
    itemTitle.textContent = item.title;
    const itemSpot = document.createElement('small');
    itemSpot.textContent = item.spot;
    copy.append(itemTitle, itemSpot);

    const go = document.createElement('span');
    go.className = 'todo-go';
    go.setAttribute('aria-hidden', 'true');
    go.textContent = '→';

    row.append(check, copy, go);
    row.addEventListener('click', () => {
      cancelAutoCollapse();
      row.blur();
      onTravel(item.targetId);
      container.querySelector('canvas')?.focus({ preventScroll: true });
    });
    list.append(row);
    rowMap.set(item.id, { button: row, check });
  }

  const footer = document.createElement('div');
  footer.className = 'todo-footer';
  footer.textContent = touch ? 'Tap any item to go there' : 'Click any item to go there · [L]';

  card.append(header, list, footer);
  root.append(chip, card);
  container.append(root);

  let expanded = false;
  let entered = false;
  let suppressed = false;
  let autoCollapseTimer: ReturnType<typeof setTimeout> | undefined;

  function cancelAutoCollapse() {
    clearTimeout(autoCollapseTimer);
    autoCollapseTimer = undefined;
  }

  function render() {
    const count = state.count;
    const total = state.total;
    const allDone = count >= total;
    chip.textContent = allDone ? `Things to Do · ${count}/${total} ✓` : `Things to Do · ${count}/${total}`;
    chip.classList.toggle('all-done', allDone);
    chip.setAttribute('aria-expanded', String(expanded));
    chip.hidden = expanded;
    card.hidden = !expanded;
    title.textContent = allDone ? `Things to Do (${count}/${total} ✓)` : `Things to Do (${count}/${total})`;

    for (const item of TODO_ITEMS) {
      const done = state.has(item.id);
      const entry = rowMap.get(item.id)!;
      entry.button.classList.toggle('done', done);
      entry.check.textContent = done ? '✓' : '';
    }
  }

  function setExpanded(next: boolean, persist = true) {
    expanded = next;
    if (!next) cancelAutoCollapse();
    if (persist) saveCollapsedPref(!next);
    render();
  }

  function syncVisibility() {
    root.hidden = !entered || suppressed;
  }

  chip.addEventListener('click', event => {
    cancelAutoCollapse();
    setExpanded(true, true);
    if (event.detail > 0) chip.blur();
  });
  collapseBtn.addEventListener('click', event => {
    setExpanded(false, true);
    if (event.detail > 0) {
      collapseBtn.blur();
      container.querySelector('canvas')?.focus({ preventScroll: true });
    }
  });
  card.addEventListener('pointerdown', cancelAutoCollapse);
  card.addEventListener('focusin', cancelAutoCollapse);

  render();

  return {
    onEnterGame() {
      entered = true;
      syncVisibility();
      const shouldStartExpanded = !loadCollapsedPref() && state.count < state.total;
      setExpanded(shouldStartExpanded, false);
      if (shouldStartExpanded) {
        cancelAutoCollapse();
        autoCollapseTimer = setTimeout(() => {
          setExpanded(false, true);
        }, AUTO_COLLAPSE_MS);
      }
    },
    toggle() {
      if (!entered) return;
      cancelAutoCollapse();
      setExpanded(!expanded, true);
    },
    complete(id: TodoId) {
      if (!state.complete(id)) return false;
      saveDoneIds(state.values());
      render();
      const row = rowMap.get(id)?.button;
      if (row) {
        row.classList.remove('just-checked');
        void row.offsetWidth;
        row.classList.add('just-checked');
      }
      return true;
    },
    setSuppressed(next: boolean) {
      if (suppressed === next) return;
      suppressed = next;
      syncVisibility();
    },
    has: (id: TodoId) => state.has(id),
    dispose() {
      cancelAutoCollapse();
      root.remove();
    },
  };
}
