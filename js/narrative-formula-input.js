'use strict';

const narrativeFormulaInput = (() => {
  const metrics = document.createElement('canvas').getContext('2d');

  function cleanParts(parts) {
    return parts.map((text, index) => index ? text.replace(/^\s*\.(?=\s|$)/, '') : text);
  }

  function appendBlank(sentence, { text, value, label, placeholder = '', responsiveHint, workbench, onInput }) {
    // Keep an attached particle or word ending with its blank when the line wraps.
    const suffix = text.match(/^\S+/)?.[0] ?? '';
    const group = document.createElement('span');
    group.className = 'narrative-formula-group';
    const box = document.createElement('span');
    box.className = 'narrative-formula-box';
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

    function size() {
      // A final newline needs a character after it to give the last line height.
      mirror.textContent = blank.value + '\u200b';
      if (workbench) {
        const length = blank.value.split('\n').reduce((longest, line) => {
          const width = [...line].reduce((sum, char) => sum + (/^[\x00-\x7f]$/.test(char) ? 1 : 1.7), 2);
          return Math.max(longest, width);
        }, 0);
        box.style.setProperty('--blank-size', Math.min(36, Math.max(10, length)) + 'ch');
        return;
      }
      if (!blank.isConnected) return;
      const style = getComputedStyle(blank);
      metrics.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const display = blank.value || placeholder || '가나다';
      const textWidth = display.split('\n').reduce((longest, line) =>
        Math.max(longest, metrics.measureText(line).width), 0);
      const insets = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight)
        + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
      box.style.setProperty('--blank-size', Math.ceil(textWidth + insets + 2) + 'px');
      if (responsiveHint && !blank.value && textWidth) {
        blank.style.setProperty('--hint-scale', parseFloat(style.fontSize) / textWidth);
        blank.style.setProperty('--hint-insets', (insets + 7) + 'px');
      }
    }

    function setValue(text) {
      blank.value = text;
      size();
    }

    blank.addEventListener('input', () => {
      size();
      onInput(blank.value);
    });
    setValue(value);
    if (!workbench) {
      requestAnimationFrame(size);
      if (document.fonts.status === 'loading') document.fonts.ready.then(size);
    }
    return setValue;
  }

  return { cleanParts, appendBlank };
})();
