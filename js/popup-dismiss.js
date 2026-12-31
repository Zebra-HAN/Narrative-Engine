/* Shared light dismiss for modal dialogs, including dynamically created dialogs.
   Wait for the complete click/tap: never dismiss a drag from inside or let the
   closing click activate the screen behind the popup. */
(() => {
  const custom = new Map();
  const outside = (element, event) => {
    const r = element.getBoundingClientRect();
    return event.clientX < r.left || event.clientX > r.right ||
      event.clientY < r.top || event.clientY > r.bottom;
  };

  window.registerPopupOutside = (overlay, panel, dismiss) => {
    if (overlay && panel) custom.set(overlay, { panel, dismiss });
  };

  function targetAt(event) {
    const target = event.target;
    if (!(target instanceof Element)) return null;
    // Browser retargets a native modal's backdrop to that dialog. Requiring
    // this target (rather than a DOM-order lookup) handles nested modals too.
    if (target instanceof HTMLDialogElement && target.open &&
        target.matches(':modal') && outside(target, event)) {
      return { surface: target, dismiss: () => target.close('') };
    }
    for (const [overlay, config] of custom) {
      if (!overlay.classList.contains('active') || overlay.inert ||
          !overlay.contains(target) || config.panel.contains(target)) continue;
      if (outside(config.panel, event)) return { surface: overlay, dismiss: config.dismiss };
    }
    return null;
  }

  let press = null;
  document.addEventListener('pointerdown', event => {
    press = null;
    if (!event.isPrimary || event.button !== 0) return;
    const hit = targetAt(event);
    if (hit) press = { ...hit, id: event.pointerId, x: event.clientX, y: event.clientY, released: false };
  }, true);
  document.addEventListener('pointermove', event => {
    if (press?.id === event.pointerId &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12) press = null;
  }, true);
  document.addEventListener('pointercancel', event => {
    if (press?.id === event.pointerId) press = null;
  }, true);
  document.addEventListener('pointerup', event => {
    if (press?.id !== event.pointerId) return;
    press.released = targetAt(event)?.surface === press.surface &&
      Math.hypot(event.clientX - press.x, event.clientY - press.y) <= 12;
  }, true);
  document.addEventListener('click', event => {
    const started = press;
    press = null;
    if (!started?.released || targetAt(event)?.surface !== started.surface) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    started.dismiss();
  }, true);
})();
