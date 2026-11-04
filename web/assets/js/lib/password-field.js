// Progressive show/hide support for every password-type input. The native input
// stays in place, so ids, names, validation and password managers keep working.
import { icon } from './icons.js?v=20261104-filetabs1';

let serial = 0;

function enhance(input) {
  if (input.dataset.passwordToggleReady || input.dataset.passwordToggle === 'off') return;
  input.dataset.passwordToggleReady = 'true';
  if (!input.id) input.id = `password-field-${++serial}`;
  input.autocapitalize = 'off';
  input.autocorrect = 'off';
  input.spellcheck = false;

  const noun = input.dataset.passwordToggleLabel || 'password';
  const wrapper = document.createElement('span');
  wrapper.className = 'password-field';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'password-toggle';
  button.setAttribute('aria-controls', input.id);
  button.setAttribute('aria-pressed', 'false');
  button.innerHTML = `${icon('eye', 'class="pw-eye-open"')}${icon('eyeOff', 'class="pw-eye-off"')}`;

  function setVisible(visible, preserveCaret = true) {
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const hadFocus = document.activeElement === input;
    input.type = visible ? 'text' : 'password';
    button.setAttribute('aria-pressed', String(visible));
    button.setAttribute('aria-label', `${visible ? 'Hide' : 'Show'} ${noun}`);
    button.title = `${visible ? 'Hide' : 'Show'} ${noun}`;
    if (preserveCaret && hadFocus) {
      input.focus({ preventScroll: true });
      const restoreCaret = () => {
        if (document.activeElement !== input) return;
        try { input.setSelectionRange(start, end); } catch { /* Not all input types support selection. */ }
      };
      restoreCaret();
      // Chromium can reset a password input's selection after the click event.
      if (window.requestAnimationFrame) window.requestAnimationFrame(restoreCaret);
      else setTimeout(restoreCaret, 0);
    }
  }

  button.setAttribute('aria-label', `Show ${noun}`);
  button.title = `Show ${noun}`;
  // Pointer users keep typing where they were; keyboard users stay on the button.
  button.addEventListener('mousedown', (event) => event.preventDefault());
  button.addEventListener('click', () => setVisible(input.type === 'password'));
  input.form?.addEventListener('submit', () => setVisible(false, false));

  input.before(wrapper);
  wrapper.append(input, button);
}

export function enhancePasswordFields(root) {
  if (root.nodeType === 1 && root.matches?.('input[type="password"]')) enhance(root);
  root.querySelectorAll?.('input[type="password"]:not([data-password-toggle-ready]):not([data-password-toggle="off"])').forEach(enhance);
}

export function watchPasswordFields(root, scope) {
  enhancePasswordFields(root);
  if (!('MutationObserver' in window) || scope?.signal.aborted) return () => {};
  const observer = new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType === 1) enhancePasswordFields(node);
    }
  });
  observer.observe(root, { childList: true, subtree: true });
  const stop = () => observer.disconnect();
  scope?.signal.addEventListener('abort', stop, { once: true });
  return stop;
}
