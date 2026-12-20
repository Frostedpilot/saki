// Shared dialog focus handling. The client renders dialogs with lit-html rather
// than a component framework, so this module keeps the small amount of focus
// bookkeeping (remember opener, focus first control, trap Tab, restore on close)
// in one place.

const FOCUSABLE = [
  'button:not([disabled])',
  '[href]',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const openers = new Map<string, HTMLElement | null>();
const callbacks = new Map<string, (_el: Element | undefined) => void>();

/**
 * Stable ref callback per dialog key. lit-html re-runs an inline ref callback
 * whenever its identity changes on a re-render; a stable callback keeps focus
 * anchored while background events (bot turns, cut-ins) repaint the board.
 */
export function dialogRef(key: string): (_el: Element | undefined) => void {
  let cb = callbacks.get(key);
  if (!cb) {
    cb = (el: Element | undefined) => {
      if (el) bindDialog(key, el);
      else releaseDialog(key);
    };
    callbacks.set(key, cb);
  }
  return cb;
}

/** Associates an opened dialog element with a key and focuses its first control. */
export function bindDialog(key: string, el: Element | undefined | null): void {
  if (!el) {
    releaseDialog(key);
    return;
  }
  const node = el as HTMLElement;
  node.dataset.dialogKey = key;
  if (!openers.has(key)) {
    const active = document.activeElement;
    openers.set(key, active instanceof HTMLElement && !node.contains(active) ? active : null);
    queueMicrotask(() => {
      if (!node.isConnected) return;
      const target =
        node.querySelector<HTMLElement>('[data-autofocus]') || node.querySelector<HTMLElement>(FOCUSABLE) || node;
      target.focus();
    });
  }
}

/** Called when the dialog unmounts: gives focus back to whatever opened it. */
export function releaseDialog(key: string): void {
  const previous = openers.get(key);
  openers.delete(key);
  if (previous && previous.isConnected) {
    queueMicrotask(() => {
      if (previous.isConnected) previous.focus();
    });
  }
}

export function focusableIn(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.getClientRects().length > 0 && el.getAttribute('aria-hidden') !== 'true'
  );
}

/** Handles Tab wrapping and optional Escape-to-close for a modal container. */
export function handleDialogKeydown(e: KeyboardEvent, container: HTMLElement | null, onEscape?: () => void): void {
  if (e.key === 'Escape' && onEscape) {
    e.preventDefault();
    e.stopPropagation();
    onEscape();
    return;
  }
  if (e.key !== 'Tab' || !container) return;
  const items = focusableIn(container);
  if (items.length === 0) {
    e.preventDefault();
    container.focus();
    return;
  }
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (e.shiftKey) {
    if (active === first || active === container || !container.contains(active)) {
      e.preventDefault();
      last.focus();
    }
  } else if (active === last || !container.contains(active)) {
    e.preventDefault();
    first.focus();
  }
}
