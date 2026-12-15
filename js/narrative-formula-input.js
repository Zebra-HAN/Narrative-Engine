'use strict';

const narrativeFormulaInput = (() => {
  function cleanParts(parts) {
    return parts.map((text, index) => index ? text.replace(/^\s*\.(?=\s|$)/, '') : text);
  }

  function appendBlank(sentence, { text, value, label, placeholder = '', workbench, onInput }) {
    // Keep an attached particle or word ending with its blank when the line wraps.
    const suffix = text.match(/^\S+/)?.[0] ?? '';
    const group = document.createElement('span');
    group.className = 'narrative-formula-group';
    const box = document.createElement('span');
    box.className = 'narrative-formula-box';
    if (workbench) box.classList.add('narrative-formula-box-workbench');
    const mirror = document.createElement('span');
    mirror.className = 'narrative-formula-mirror';
    mirror.setAttribute('aria-hidden', 'true');
    const blank = document.createElement('textarea');
    blank.className = 'narrative-formula-blank';
    blank.rows = 1;
    blank.placeholder = placeholder;
    blank.setAttribute('aria-label', label);
    if (placeholder && !workbench) blank.classList.add('narrative-formula-hint');
    box.append(mirror, blank);
    group.append(box);
    if (suffix) {
      const ending = document.createElement('span');
      ending.textContent = suffix;
      group.append(ending);
    }
    sentence.append(group, text.slice(suffix.length));

    // The browser sizes the box from the same text and typography as the control.
    function syncMirror() {
      const display = blank.value || placeholder || '가나다';
      // Preserve the height of an empty last line after a newline.
      mirror.textContent = display.endsWith('\n') ? display + '\u200b' : display;
    }

    function setValue(text) {
      blank.value = text;
      syncMirror();
    }

    blank.addEventListener('input', () => {
      syncMirror();
      onInput(blank.value);
    });
    setValue(value);
    return setValue;
  }

  return { cleanParts, appendBlank };
})();
