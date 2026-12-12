(() => {
  let press;
  let releaseTimer;
  const selector = 'a[href], button:enabled, .choice, .checkbox-row, .vi-select-option[aria-disabled="false"]';

  function clearPress() {
    clearTimeout(releaseTimer);
    press?.element.classList.remove('is-pressed');
    press = null;
  }

  function startPress(target, details) {
    clearPress();
    const element = target.closest(selector);
    if (!element || element.matches(':disabled, [aria-disabled="true"]')) return;
    if (element.matches('.choice, .checkbox-row') && !element.querySelector('input:enabled')) return;
    press = { element, ...details };
    element.classList.add('is-pressed');
  }

  document.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) { clearPress(); return; }
    startPress(event.target, { pointerId: event.pointerId, x: event.clientX, y: event.clientY });
  }, { passive: true });
  document.addEventListener('pointermove', (event) => {
    if (event.pointerId !== press?.pointerId) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) clearPress();
  }, { passive: true });
  document.addEventListener('pointerup', (event) => {
    if (event.pointerId === press?.pointerId) releaseTimer = setTimeout(clearPress, 120);
  }, { passive: true });
  document.addEventListener('pointercancel', (event) => {
    if (event.pointerId === press?.pointerId) clearPress();
  }, { passive: true });
  document.addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
    if (!['Enter', ' '].includes(event.key)) return;
    if (!event.target.matches('a[href], button:enabled, .choice input:enabled, .checkbox-row input:enabled')) return;
    if (event.key === ' ' && event.target.matches('a[href]')) return;
    startPress(event.target, { key: event.key });
  });
  document.addEventListener('keyup', (event) => {
    if (event.key === press?.key) releaseTimer = setTimeout(clearPress, 120);
  });
  document.addEventListener('scroll', clearPress, { passive: true, capture: true });
  document.addEventListener('visibilitychange', clearPress);
  window.addEventListener('blur', clearPress);
  window.addEventListener('pagehide', clearPress);
})();
