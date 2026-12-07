// In-memory scroll/focus history. The caller owns routes, account transitions and rendering.
// Nothing is persisted, and callers must clear this instance on an owner change.
const focusAttributes = ['data-open','data-stage','data-track','data-view','data-nav'];

export function createNavigationPositionMemory({ document, window, content, escapeSelector }) {
  const positions = new Map();
  return {
    remember(url) {
      if (!url) return;
      const active = document.activeElement;
      const button = active?.closest?.('[data-open],[data-track],[data-view],[data-nav]');
      const focus = active?.id ? { id: active.id } : button ? Object.fromEntries(focusAttributes.filter(key => button.hasAttribute(key)).map(key => [key, button.getAttribute(key)])) : null;
      positions.set(url, { top: window.scrollY, focus });
    },
    restore(url) {
      const saved = positions.get(url);
      if (!saved) return;
      let target;
      if (saved.focus?.id) target = document.getElementById(saved.focus.id);
      else if (saved.focus) {
        const selector = Object.entries(saved.focus).map(([key,value]) => `[${key}="${escapeSelector(value)}"]`).join('');
        if (selector) target = content.querySelector(selector) || document.querySelector(selector);
      }
      target?.focus({ preventScroll: true });
      window.scrollTo({ top: saved.top, behavior: 'instant' });
    },
    clear() { positions.clear(); },
  };
}
