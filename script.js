'use strict';

(() => {
  const KEY_TO_OPERATOR = {
    '+': '+',
    '-': '−',
    '*': '×',
    '/': '÷',
  };

  const OPERATOR_WORDS = {
    '+': 'plus',
    '−': 'minus',
    '×': 'times',
    '÷': 'divided by',
  };

  const ERROR_DIVIDE_BY_ZERO = 'Cannot divide by 0';
  const ERROR_OVERFLOW = 'Overflow';
  const MAX_INPUT_DIGITS = 15;
  const MAX_VALUE = 1e21;
  const ACTIVE_DURATION_MS = 120;
  const ANNOUNCE_DELAY_MS = 50;
  const HISTORY_KEY = 'codealpha-calculator-history';
  const MAX_HISTORY = 50;
  const TOAST_DURATION_MS = 1500;
  const THEME_KEY = 'codealpha-calculator-theme';
  const ACCENT_KEY = 'codealpha-calculator-accent';
  const FX_KEY = 'codealpha-calculator-fx';
  const MAX_TILT_DEG = 8;
  const ALLOWED_THEMES = ['dark', 'light', 'contrast', 'tech'];
  const ALLOWED_ACCENTS = ['orange', 'blue', 'green', 'pink', 'purple'];
  const THEME_META_COLORS = {
    dark: '#040a1f',
    light: '#e0ecff',
    contrast: '#000000',
    tech: '#080B12',
  };

  let history = [];

  /**
   * Encapsulates calculator state, arithmetic operations, real-time preview,
   * and formatted DOM rendering without using eval() or Function().
   */
  class Calculator {
    /**
     * Initializes element references and resets state to defaults.
     * @param {HTMLElement} previousOperandEl
     * @param {HTMLElement} currentOperandEl
     * @param {HTMLElement} previewOperandEl
     */
    constructor(previousOperandEl, currentOperandEl, previewOperandEl) {
      this.previousOperandEl = previousOperandEl;
      this.currentOperandEl = currentOperandEl;
      this.previewOperandEl = previewOperandEl;
      this.suppressNextDisplayLive = false;
      this.clearAll(false);
    }

    /**
     * Resets all calculator state back to the initial zero state and clears preview.
     * Edge case: clears any active error flag and repeated-equals state; announces
     * "Cleared" only for user-initiated resets.
     * @param {boolean} [shouldAnnounce=false]
     */
    clearAll(shouldAnnounce = false) {
      this.currentOperand = '0';
      this.previousOperand = '';
      this.operation = undefined;
      this.overwrite = false;
      this.hasError = false;
      this.lastOperation = undefined;
      this.lastOperand = '';
      if (shouldAnnounce) {
        this.suppressNextDisplayLive = true;
        announce('Cleared');
      }
    }

    /**
     * Transitions the calculator into a clean error state without leaving stale
     * pending operands, operators, or repeated-equals history behind.
     * @param {string} message
     */
    showError(message) {
      this.currentOperand = message;
      this.previousOperand = '';
      this.operation = undefined;
      this.overwrite = true;
      this.hasError = true;
      this.lastOperation = undefined;
      this.lastOperand = '';
      this.suppressNextDisplayLive = true;
      announce(message === ERROR_DIVIDE_BY_ZERO ? 'Error: cannot divide by zero' : 'Error: overflow');
    }

    /**
     * Removes the last character from currentOperand.
     * Edge cases: while hasError is true, acts like AC; if overwrite is true
     * (post-result), resets to '0'; if currentOperand is empty right after
     * choosing an operator, does nothing; if slicing yields '' or '-', resets to '0'.
     */
    deleteDigit() {
      if (this.hasError) {
        this.clearAll(true);
        return;
      }

      if (this.overwrite) {
        this.currentOperand = '0';
        this.overwrite = false;
        return;
      }

      if (this.currentOperand === '') {
        return;
      }

      const sliced = this.currentOperand.toString().slice(0, -1);
      this.currentOperand = sliced === '' || sliced === '-' ? '0' : sliced;
    }

    /**
     * Appends a digit ('0'-'9') or decimal point ('.') to currentOperand.
     * Edge cases: starts fresh on overwrite or error ('.' becomes '0.', clearing
     * hasError), caps input at 15 digits while still allowing '.', blocks
     * duplicate '.', prevents leading zeros like '007', and keeps '0.' after '0'.
     * @param {string} number
     */
    appendNumber(number) {
      if (this.overwrite || this.hasError) {
        this.currentOperand = number === '.' ? '0.' : number;
        this.overwrite = false;
        this.hasError = false;
        return;
      }

      if (number === '.' && this.currentOperand.includes('.')) {
        return;
      }

      if (number !== '.') {
        const digitCount = this.currentOperand.replace(/[^0-9]/g, '').length;
        if (digitCount >= MAX_INPUT_DIGITS) {
          return;
        }
      }

      if (this.currentOperand === '' && number === '.') {
        this.currentOperand = '0.';
        return;
      }

      if (this.currentOperand === '0' && number !== '.') {
        this.currentOperand = number;
        return;
      }

      if (this.currentOperand === '0' && number === '.') {
        this.currentOperand = '0.';
        return;
      }

      this.currentOperand += number;
    }

    /**
     * Selects an arithmetic operator and chains pending expressions left to right.
     * Edge cases: ignored during an error; swaps operator if currentOperand is
     * empty or '-'; aborts immediately if intermediate compute() hits an error so
     * the error stays visible and the new operator is not applied.
     * @param {string} op
     */
    chooseOperation(op) {
      if (this.hasError) {
        return;
      }

      if ((this.currentOperand === '' || this.currentOperand === '-') && this.operation !== undefined) {
        this.operation = op;
        this.suppressNextDisplayLive = true;
        announce(`${speak(this.previousOperand)} ${OPERATOR_WORDS[op] || op}`);
        return;
      }

      if (this.currentOperand === '' && this.previousOperand === '') {
        return;
      }

      if (Number.isNaN(parseFloat(this.currentOperand)) && this.previousOperand === '') {
        return;
      }

      if (this.previousOperand !== '' && this.currentOperand !== '') {
        const computedOk = this.compute(false);
        if (!computedOk) {
          return;
        }
      }

      this.previousOperand = this.currentOperand;
      this.operation = op;
      this.currentOperand = '';
      this.overwrite = false;
      this.suppressNextDisplayLive = true;
      announce(`${speak(this.previousOperand)} ${OPERATOR_WORDS[op] || op}`);
    }

    /**
     * Rounds a finite number to 10 decimal places to prevent floating-point noise
     * such as 0.1 + 0.2 = 0.30000000000000004, and normalizes -0 to 0.
     * @param {number} value
     * @returns {number}
     */
    roundResult(value) {
      const rounded = Math.round(value * 1e10) / 1e10;
      return rounded === 0 ? 0 : rounded;
    }

    /**
     * Pure binary arithmetic helper that returns the rounded result without
     * mutating state so both compute() and real-time preview can share it.
     * Edge cases: returns null for NaN inputs, non-finite outputs, overflow
     * (|result| >= 1e21), unknown operators, or division by zero.
     * @param {number} a
     * @param {number} b
     * @param {string} op
     * @returns {number | null}
     */
    calculate(a, b, op) {
      if (Number.isNaN(a) || Number.isNaN(b)) {
        return null;
      }

      let result;

      switch (op) {
        case '+':
          result = a + b;
          break;
        case '−':
          result = a - b;
          break;
        case '×':
          result = a * b;
          break;
        case '÷':
          if (b === 0) {
            return null;
          }
          result = a / b;
          break;
        default:
          return null;
      }

      if (!Number.isFinite(result) || Math.abs(result) >= MAX_VALUE) {
        return null;
      }

      const rounded = this.roundResult(result);
      if (!Number.isFinite(rounded) || Math.abs(rounded) >= MAX_VALUE) {
        return null;
      }

      return rounded;
    }

    /**
     * Evaluates a pending binary operation or repeats the last "=" operation when
     * no pending operator exists.
     * Edge cases: ignored during errors; does nothing when an operator is selected
     * without a second operand; handles division by zero and >= 1e21 overflow via
     * showError(); only saves lastOperation/lastOperand on explicit "=" presses.
     * @param {boolean} [saveForRepeat=true]
     * @returns {boolean} True when a calculation succeeded, otherwise false.
     */
    compute(saveForRepeat = true) {
      if (this.hasError) {
        return false;
      }

      if (this.operation === undefined && this.previousOperand === '') {
        if (!saveForRepeat || this.lastOperation === undefined || this.lastOperand === '') {
          return false;
        }

        const current = parseFloat(this.currentOperand);
        const repeatRight = parseFloat(this.lastOperand);
        if (Number.isNaN(current) || Number.isNaN(repeatRight)) {
          return false;
        }

        if (this.lastOperation === '÷' && repeatRight === 0) {
          this.showError(ERROR_DIVIDE_BY_ZERO);
          return false;
        }

        const result = this.calculate(current, repeatRight, this.lastOperation);
        if (result === null) {
          this.showError(ERROR_OVERFLOW);
          return false;
        }

        const rawExpression = `${String(current)} ${this.lastOperation} ${String(repeatRight)}`;
        const rawResult = String(result);

        this.currentOperand = rawResult;
        this.overwrite = true;
        this.suppressNextDisplayLive = true;
        announce(`${speak(current)} ${OPERATOR_WORDS[this.lastOperation] || this.lastOperation} ${speak(repeatRight)} equals ${speak(rawResult)}`);

        addToHistory(rawExpression, rawResult);
        return true;
      }

      if (this.operation === undefined || this.previousOperand === '' || this.currentOperand === '') {
        return false;
      }

      const prev = parseFloat(this.previousOperand);
      const current = parseFloat(this.currentOperand);
      if (Number.isNaN(prev) || Number.isNaN(current)) {
        return false;
      }

      if (this.operation === '÷' && current === 0) {
        this.showError(ERROR_DIVIDE_BY_ZERO);
        return false;
      }

      const result = this.calculate(prev, current, this.operation);
      if (result === null) {
        this.showError(ERROR_OVERFLOW);
        return false;
      }

      const completedOp = this.operation;
      const rawExpression = `${String(prev)} ${completedOp} ${String(current)}`;
      const rawResult = String(result);

      if (saveForRepeat) {
        this.lastOperation = completedOp;
        this.lastOperand = String(current);
        this.suppressNextDisplayLive = true;
        announce(`${speak(prev)} ${OPERATOR_WORDS[completedOp] || completedOp} ${speak(current)} equals ${speak(rawResult)}`);
      }

      this.currentOperand = rawResult;
      this.previousOperand = '';
      this.operation = undefined;
      this.overwrite = true;

      addToHistory(rawExpression, rawResult);
      return true;
    }

    /**
     * Divides currentOperand by 100 using the same precision rounding.
     * Edge cases: ignored during errors, empty strings, or non-numeric input;
     * triggers Overflow error if result is non-finite or >= 1e21.
     */
    percent() {
      if (this.hasError || this.currentOperand === '') {
        return;
      }

      const current = parseFloat(this.currentOperand);
      if (Number.isNaN(current)) {
        return;
      }

      const result = this.roundResult(current / 100);
      if (!Number.isFinite(result) || Math.abs(result) >= MAX_VALUE) {
        this.showError(ERROR_OVERFLOW);
        return;
      }

      this.currentOperand = String(result);
    }

    /**
     * Formats numeric strings with thousands separators while preserving trailing
     * decimal points, scientific notation, empty strings, and error messages.
     * @param {string} numberStr
     * @returns {string}
     */
    formatDisplayNumber(numberStr) {
      if (numberStr === '') {
        return '';
      }

      if (numberStr === '-' || Number.isNaN(Number(numberStr))) {
        return numberStr;
      }

      if (numberStr.includes('e') || numberStr.includes('E')) {
        return numberStr;
      }

      const [integerPart, decimalPart] = numberStr.split('.');
      const formattedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

      if (decimalPart !== undefined) {
        return `${formattedInteger}.${decimalPart}`;
      }

      return formattedInteger;
    }

    /**
     * Returns the raw non-destructive preview result if all operands and operator exist.
     * Edge case: returns null during error state, incomplete expressions, division by zero, or overflow.
     * @returns {number | null}
     */
    getPreviewRawValue() {
      if (this.hasError || this.previousOperand === '' || this.operation === undefined || this.currentOperand === '') {
        return null;
      }

      const prev = parseFloat(this.previousOperand);
      const current = parseFloat(this.currentOperand);
      return this.calculate(prev, current, this.operation);
    }

    /**
     * Computes the non-destructive real-time preview string when previousOperand,
     * operation, and currentOperand are all available.
     * Edge case: returns '' instead of an error for division by zero.
     * @returns {string}
     */
    getPreviewText() {
      const previewResult = this.getPreviewRawValue();

      if (previewResult === null) {
        return '';
      }

      return `= ${this.formatDisplayNumber(String(previewResult))}`;
    }

    /**
     * Synchronizes the previous, current, and preview display elements with state.
     * Edge case: temporarily disables aria-live on currentOperandEl when a full
     * sentence announcement is already queued in [data-sr-announcer].
     */
    updateDisplay() {
      const suppressLive = this.suppressNextDisplayLive;
      this.suppressNextDisplayLive = false;
      this.currentOperandEl.setAttribute('aria-live', suppressLive ? 'off' : 'polite');
      this.currentOperandEl.textContent = this.formatDisplayNumber(this.currentOperand);

      if (this.operation !== undefined && this.previousOperand !== '') {
        this.previousOperandEl.textContent = `${this.formatDisplayNumber(this.previousOperand)} ${this.operation}`;
      } else {
        this.previousOperandEl.textContent = '';
      }

      this.previewOperandEl.textContent = this.getPreviewText();
    }
  }

  const previousOperandEl = document.querySelector('[data-previous-operand]');
  const currentOperandEl = document.querySelector('[data-current-operand]');
  const previewOperandEl = document.querySelector('[data-preview-operand]');
  const calculatorEl = document.querySelector('.calculator');
  const keypadEl = document.getElementById('keypad');
  const skipLinkEl = document.querySelector('.skip-link');
  const announcerEl = document.querySelector('[data-sr-announcer]');
  const numberButtons = document.querySelectorAll('[data-number]');
  const operatorButtons = document.querySelectorAll('[data-operator]');
  const actionButtons = document.querySelectorAll('[data-action]');
  const historyToggleBtn = document.querySelector('[data-history-toggle]');
  const historyPanelEl = document.querySelector('[data-history-panel]');
  const historyClearBtn = document.querySelector('[data-history-clear]');
  const historyCloseBtn = document.querySelector('[data-history-close]');
  const historyListEl = document.querySelector('[data-history-list]');
  const historyEmptyEl = document.querySelector('[data-history-empty]');
  const copyBtn = document.querySelector('[data-copy-btn]');
  const toastEl = document.querySelector('[data-toast]');
  const themeToggleBtn = document.querySelector('[data-theme-toggle]');
  const fxToggleBtn = document.querySelector('[data-fx-toggle]');
  const themeMenuEl = document.querySelector('[data-theme-menu]');
  const themeOptionBtns = document.querySelectorAll('[data-theme-option]');
  const accentOptionBtns = document.querySelectorAll('[data-accent-option]');

  const calculator = new Calculator(previousOperandEl, currentOperandEl, previewOperandEl);
  const activeTimers = new WeakMap();
  let toastTimer = null;
  let copyIconTimer = null;
  let announceTimer = null;
  let fxEnabled = true;
  let tiltRafId = null;

  /**
   * Converts a raw numeric string into spoken-friendly text without commas or
   * a trailing decimal point (e.g. "-5.5" -> "minus 5.5", "12." -> "12").
   * @param {string | number} value
   * @returns {string}
   */
  function speak(value) {
    const raw = String(value).replace(/,/g, '').trim();
    if (raw === '') {
      return '';
    }

    const withoutTrailingDot = raw.endsWith('.') ? raw.slice(0, -1) : raw;
    if (withoutTrailingDot.startsWith('-')) {
      return `minus ${withoutTrailingDot.slice(1)}`;
    }

    return withoutTrailingDot;
  }

  /**
   * Announces a message in the visually hidden live region, clearing first with
   * a 50ms delay so repeated identical announcements still trigger screen readers.
   * @param {string} message
   */
  function announce(message) {
    try {
      if (!announcerEl) {
        return;
      }

      if (announceTimer !== null) {
        window.clearTimeout(announceTimer);
        announceTimer = null;
      }

      announcerEl.textContent = '';
      announceTimer = window.setTimeout(() => {
        try {
          announcerEl.textContent = message;
        } catch (_innerError) {
          // Ignore live-region errors.
        }
        announceTimer = null;
      }, ANNOUNCE_DELAY_MS);
    } catch (_error) {
      // Ignore live-region errors.
    }
  }

  /**
   * Loads saved calculation history from localStorage safely.
   * Edge case: falls back to [] if storage is blocked, missing, or corrupted JSON.
   */
  function loadHistory() {
    try {
      const raw = window.localStorage.getItem(HISTORY_KEY);
      if (!raw) {
        history = [];
        return;
      }

      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        history = [];
        return;
      }

      history = parsed
        .filter((item) => item && typeof item.expression === 'string' && typeof item.result === 'string')
        .slice(0, MAX_HISTORY);
    } catch (_error) {
      history = [];
    }
  }

  /**
   * Saves the current calculation history array to localStorage safely.
   * Edge case: ignores errors if localStorage is blocked or quota-exceeded.
   */
  function saveHistory() {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch (_error) {
      // Calculator remains functional even when localStorage is unavailable.
    }
  }

  /**
   * Formats a raw "left op right" expression string using thousands separators.
   * @param {string} expression
   * @returns {string}
   */
  function formatHistoryExpression(expression) {
    const parts = expression.split(' ');
    if (parts.length !== 3) {
      return expression;
    }

    const [left, op, right] = parts;
    return `${calculator.formatDisplayNumber(left)} ${op} ${calculator.formatDisplayNumber(right)}`;
  }

  /**
   * Renders the calculation history list using DOM APIs (no innerHTML) and
   * updates empty-state visibility and Clear History button disabled state.
   */
  function renderHistory() {
    const fragment = document.createDocumentFragment();

    history.forEach((entry, index) => {
      const listItem = document.createElement('li');
      const itemButton = document.createElement('button');
      itemButton.type = 'button';
      itemButton.className = 'history-item';
      itemButton.dataset.historyIndex = String(index);
      itemButton.title = 'Click to reuse this result';

      const expressionSpan = document.createElement('span');
      expressionSpan.className = 'history-expression';
      expressionSpan.textContent = formatHistoryExpression(entry.expression);

      const resultSpan = document.createElement('span');
      resultSpan.className = 'history-result';
      resultSpan.textContent = `= ${calculator.formatDisplayNumber(entry.result)}`;

      itemButton.append(expressionSpan, resultSpan);
      listItem.appendChild(itemButton);
      fragment.appendChild(listItem);
    });

    historyListEl.replaceChildren(fragment);

    const isEmpty = history.length === 0;
    historyListEl.hidden = isEmpty;
    historyEmptyEl.hidden = !isEmpty;
    historyClearBtn.disabled = isEmpty;
  }

  /**
   * Prepends a completed calculation to history, caps at MAX_HISTORY, persists,
   * and refreshes the rendered drawer.
   * @param {string} expression
   * @param {string} result
   */
  function addToHistory(expression, result) {
    history.unshift({ expression, result });
    if (history.length > MAX_HISTORY) {
      history.length = MAX_HISTORY;
    }
    saveHistory();
    renderHistory();
  }

  /**
   * Opens or closes the calculation history drawer, updates ARIA/inert state,
   * moves focus to the close button on open, and restores toggle focus on close.
   * Edge case: closes the theme popover first when opening so they never overlap.
   * @param {boolean} [forceState]
   * @param {boolean} [restoreFocus=true]
   */
  function toggleHistory(forceState, restoreFocus = true) {
    const isOpen = historyPanelEl.classList.contains('open');
    const nextOpen = typeof forceState === 'boolean' ? forceState : !isOpen;

    if (nextOpen) {
      resetTilt();
      if (!themeMenuEl.hidden) {
        toggleThemeMenu(false, false);
      }
    }

    historyPanelEl.classList.toggle('open', nextOpen);
    historyPanelEl.inert = !nextOpen;
    historyToggleBtn.setAttribute('aria-expanded', String(nextOpen));
    historyPanelEl.setAttribute('aria-hidden', String(!nextOpen));

    if (nextOpen !== isOpen) {
      if (nextOpen) {
        announce('History drawer opened');
        void historyPanelEl.offsetWidth;
        historyCloseBtn.focus({ preventScroll: true });
      } else {
        announce('History drawer closed');
        if (restoreFocus) {
          historyToggleBtn.focus({ preventScroll: true });
        }
      }
      if (calculatorEl) {
        calculatorEl.scrollLeft = 0;
      }
    }
  }

  /**
   * Reads a saved theme name from localStorage and validates against ALLOWED_THEMES.
   * @returns {'dark' | 'light' | 'contrast' | null}
   */
  function getSavedTheme() {
    try {
      const saved = window.localStorage.getItem(THEME_KEY);
      return ALLOWED_THEMES.includes(saved) ? saved : null;
    } catch (_error) {
      return null;
    }
  }

  /**
   * Reads a saved accent name from localStorage and validates against ALLOWED_ACCENTS.
   * @returns {'orange' | 'blue' | 'green' | 'pink' | 'purple' | null}
   */
  function getSavedAccent() {
    try {
      const saved = window.localStorage.getItem(ACCENT_KEY);
      return ALLOWED_ACCENTS.includes(saved) ? saved : null;
    } catch (_error) {
      return null;
    }
  }

  /**
   * Resolves the initial theme from saved storage or system color-scheme preference.
   * Edge case: defaults to 'dark' if window.matchMedia is unavailable.
   * @returns {'dark' | 'light' | 'contrast'}
   */
  function getInitialTheme() {
    const saved = getSavedTheme();
    if (saved) {
      return saved;
    }

    if (typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }

    return 'dark';
  }

  /**
   * Applies a theme to <html>, syncs aria-pressed and <meta name="theme-color">,
   * and optionally persists the manual choice to localStorage.
   * @param {string} theme
   * @param {boolean} [persist=true]
   */
  function applyTheme(theme, persist = true) {
    const validTheme = ALLOWED_THEMES.includes(theme) ? theme : 'dark';
    document.documentElement.dataset.theme = validTheme;

    themeOptionBtns.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.themeOption === validTheme));
    });

    let metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (!metaThemeColor) {
      metaThemeColor = document.createElement('meta');
      metaThemeColor.name = 'theme-color';
      document.head.appendChild(metaThemeColor);
    }
    metaThemeColor.content = THEME_META_COLORS[validTheme];

    if (persist) {
      try {
        window.localStorage.setItem(THEME_KEY, validTheme);
      } catch (_error) {
        // Theme still works when localStorage is blocked.
      }
    }
  }

  /**
   * Applies an accent preset to <html>, updates aria-pressed on swatches,
   * and optionally persists the choice to localStorage.
   * @param {string} accent
   * @param {boolean} [persist=true]
   */
  function applyAccent(accent, persist = true) {
    const validAccent = ALLOWED_ACCENTS.includes(accent) ? accent : 'purple';
    document.documentElement.dataset.accent = validAccent;

    accentOptionBtns.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.accentOption === validAccent));
    });

    if (persist) {
      try {
        window.localStorage.setItem(ACCENT_KEY, validAccent);
      } catch (_error) {
        // Accent still works when localStorage is blocked.
      }
    }
  }

  /**
   * Shows or hides the theme popover, manages focus and inert state, and updates
   * aria-expanded on the toggle button.
   * Edge case: closes the History drawer when opening so overlays never overlap.
   * @param {boolean} [forceState]
   * @param {boolean} [restoreFocus=true]
   */
  function toggleThemeMenu(forceState, restoreFocus = true) {
    const isOpen = !themeMenuEl.hidden;
    const nextOpen = typeof forceState === 'boolean' ? forceState : !isOpen;

    if (nextOpen) {
      resetTilt();
      if (historyPanelEl.classList.contains('open')) {
        toggleHistory(false, false);
      }
    }

    themeMenuEl.hidden = !nextOpen;
    themeMenuEl.inert = !nextOpen;
    themeToggleBtn.setAttribute('aria-expanded', String(nextOpen));

    if (nextOpen !== isOpen) {
      if (nextOpen) {
        announce('Theme menu opened');
        if (themeOptionBtns[0]) {
          themeOptionBtns[0].focus({ preventScroll: true });
        }
      } else {
        announce('Theme menu closed');
        if (restoreFocus) {
          themeToggleBtn.focus({ preventScroll: true });
        }
      }
    }
  }

  /**
   * Tracks OS color-scheme changes until the user saves a manual theme preference.
   */
  function initSystemThemeListener() {
    if (typeof window.matchMedia !== 'function') {
      return;
    }

    const colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemThemeChange = (event) => {
      if (getSavedTheme() !== null) {
        return;
      }
      applyTheme(event.matches ? 'dark' : 'light', false);
    };

    if (typeof colorSchemeQuery.addEventListener === 'function') {
      colorSchemeQuery.addEventListener('change', handleSystemThemeChange);
    } else if (typeof colorSchemeQuery.addListener === 'function') {
      colorSchemeQuery.addListener(handleSystemThemeChange);
    }
  }

  /**
   * Checks whether the user prefers reduced motion via media query.
   * @returns {boolean}
   */
  function prefersReducedMotion() {
    return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /**
   * Reads saved 3D effects preference ('on' or 'off') from localStorage safely.
   * @returns {'on' | 'off' | null}
   */
  function getSavedFx() {
    try {
      const saved = window.localStorage.getItem(FX_KEY);
      return saved === 'on' || saved === 'off' ? saved : null;
    } catch (_error) {
      return null;
    }
  }

  /**
   * Resets 3D tilt and glare CSS custom properties smoothly back to rest.
   */
  function resetTilt() {
    if (tiltRafId !== null) {
      window.cancelAnimationFrame(tiltRafId);
      tiltRafId = null;
    }

    if (!calculatorEl) {
      return;
    }

    calculatorEl.classList.remove('is-tilting');
    calculatorEl.style.setProperty('--tilt-x', '0deg');
    calculatorEl.style.setProperty('--tilt-y', '0deg');
    calculatorEl.style.setProperty('--glare-opacity', '0');
  }

  /**
   * Applies the 3D effects toggle state, updates ARIA attributes, and optionally persists.
   * @param {boolean} enabled
   * @param {boolean} [persist=true]
   */
  function applyFx(enabled, persist = true) {
    fxEnabled = Boolean(enabled);
    document.documentElement.dataset.fx = fxEnabled ? 'on' : 'off';

    if (fxToggleBtn) {
      fxToggleBtn.setAttribute('aria-pressed', String(fxEnabled));
      fxToggleBtn.setAttribute('aria-label', fxEnabled ? 'Turn off 3D effects' : 'Turn on 3D effects');
    }

    if (!fxEnabled) {
      resetTilt();
    }

    if (persist) {
      try {
        window.localStorage.setItem(FX_KEY, fxEnabled ? 'on' : 'off');
      } catch (_error) {
        // 3D toggle still works when localStorage is blocked.
      }
    }
  }

  /**
   * Toggles 3D tilt/glare effects and announces the new state to screen readers.
   */
  function toggleFx() {
    applyFx(!fxEnabled, true);
    announce(fxEnabled ? '3D effects enabled' : '3D effects disabled');
  }

  /**
   * Updates 3D tilt angles and glare position in response to pointer movement.
   * Edge case: skips touch pointers, reduced motion, disabled state, and open overlays.
   * @param {PointerEvent} event
   */
  function handleCalculatorPointerMove(event) {
    if (!fxEnabled || prefersReducedMotion() || event.pointerType === 'touch') {
      return;
    }

    if (historyPanelEl.classList.contains('open') || !themeMenuEl.hidden) {
      resetTilt();
      return;
    }

    const rect = calculatorEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }

    const px = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
    const py = Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1);
    const tiltY = (px - 0.5) * (MAX_TILT_DEG * 2);
    const tiltX = (0.5 - py) * (MAX_TILT_DEG * 2);

    if (tiltRafId !== null) {
      window.cancelAnimationFrame(tiltRafId);
    }

    tiltRafId = window.requestAnimationFrame(() => {
      calculatorEl.classList.add('is-tilting');
      calculatorEl.style.setProperty('--tilt-x', `${tiltX.toFixed(2)}deg`);
      calculatorEl.style.setProperty('--tilt-y', `${tiltY.toFixed(2)}deg`);
      calculatorEl.style.setProperty('--glare-x', `${(px * 100).toFixed(1)}%`);
      calculatorEl.style.setProperty('--glare-y', `${(py * 100).toFixed(1)}%`);
      calculatorEl.style.setProperty('--glare-opacity', '1');
      tiltRafId = null;
    });
  }

  /**
   * Reuses a clicked history entry's result in the main calculator display.
   * Edge case: closes the drawer automatically on narrow screens (< 500px).
   * @param {MouseEvent} event
   */
  function handleHistoryListClick(event) {
    const itemButton = event.target.closest('[data-history-index]');
    if (!itemButton || !historyListEl.contains(itemButton)) {
      return;
    }

    blurOnPointerClick(event, itemButton);

    const index = Number(itemButton.dataset.historyIndex);
    const entry = history[index];
    if (!entry) {
      return;
    }

    calculator.currentOperand = entry.result;
    calculator.previousOperand = '';
    calculator.operation = undefined;
    calculator.overwrite = true;
    calculator.hasError = false;
    calculator.lastOperation = undefined;
    calculator.lastOperand = '';
    calculator.suppressNextDisplayLive = true;

    if (window.innerWidth < 500) {
      toggleHistory(false, true);
    }

    announce(`Loaded ${speak(entry.result)} from history`);
    calculator.updateDisplay();
  }

  /**
   * Clears all calculation history from state, localStorage, and the drawer UI.
   */
  function handleClearHistory() {
    history = [];
    try {
      window.localStorage.removeItem(HISTORY_KEY);
    } catch (_error) {
      // Ignore blocked storage.
    }
    renderHistory();
  }

  /**
   * Copies text using the async Clipboard API when available in a secure context,
   * falling back to an off-screen textarea and document.execCommand('copy').
   * @param {string} text
   * @returns {Promise<boolean>}
   */
  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_error) {
        // Fall through to execCommand fallback if Clipboard API is denied or fails.
      }
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';

    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);

    let succeeded = false;
    try {
      succeeded = document.execCommand('copy');
    } catch (_error) {
      succeeded = false;
    } finally {
      textarea.remove();
    }

    return succeeded;
  }

  /**
   * Extracts the unformatted copyable numeric string from calculator state.
   * Edge cases: returns '' during error states; falls back to live preview when
   * currentOperand is empty; strips a trailing decimal point (e.g. "12." -> "12").
   * @returns {string}
   */
  function getCopyValue() {
    if (calculator.hasError) {
      return '';
    }

    const rawCurrent = calculator.currentOperand;

    if (rawCurrent === '') {
      const previewResult = calculator.getPreviewRawValue();
      return previewResult === null ? '' : String(previewResult);
    }

    if (rawCurrent === '-' || Number.isNaN(Number(rawCurrent))) {
      return '';
    }

    return rawCurrent.endsWith('.') ? rawCurrent.slice(0, -1) : rawCurrent;
  }

  /**
   * Displays a temporary toast message inside the calculator card for 1500ms.
   * Edge case: clears any active toast timer so rapid clicks restart the duration.
   * @param {string} message
   * @param {boolean} [isError=false]
   */
  function showToast(message, isError = false) {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }

    toastEl.textContent = message;
    toastEl.classList.toggle('error', isError);
    toastEl.classList.add('show');

    toastTimer = window.setTimeout(() => {
      toastEl.classList.remove('show', 'error');
      toastTimer = null;
    }, TOAST_DURATION_MS);
  }

  /**
   * Handles clicks on the copy button, copying raw state and showing feedback.
   * @param {MouseEvent} event
   */
  async function handleCopyClick(event) {
    blurOnPointerClick(event, copyBtn);

    const value = getCopyValue();
    if (value === '') {
      showToast('Nothing to copy', true);
      return;
    }

    const copied = await copyToClipboard(value);
    if (!copied) {
      showToast('Copy failed', true);
      return;
    }

    showToast('Copied!');

    if (copyIconTimer !== null) {
      window.clearTimeout(copyIconTimer);
      copyIconTimer = null;
    }

    copyBtn.classList.add('copied');
    copyIconTimer = window.setTimeout(() => {
      copyBtn.classList.remove('copied');
      copyIconTimer = null;
    }, TOAST_DURATION_MS);
  }

  /**
   * Removes the .active highlight class and clears any pending removal timer.
   * @param {HTMLElement | null} button
   */
  function deactivateButton(button) {
    if (!button) {
      return;
    }

    const existingTimer = activeTimers.get(button);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
      activeTimers.delete(button);
    }

    button.classList.remove('active');
  }

  /**
   * Briefly applies the .active class to a button to mirror :active on keyboard input.
   * Edge case: resets any pending timer so rapid presses keep the highlight visible.
   * @param {HTMLElement | null} button
   */
  function activateButton(button) {
    if (!button) {
      return;
    }

    deactivateButton(button);
    button.classList.add('active');

    const timerId = window.setTimeout(() => {
      deactivateButton(button);
    }, ACTIVE_DURATION_MS);

    activeTimers.set(button, timerId);
  }

  /**
   * Clears any lingering .active or .pressed classes across all keypad buttons
   * (e.g. when the browser window loses focus while holding a key).
   */
  function clearAllActiveButtons() {
    document.querySelectorAll('.buttons-grid button.active, .buttons-grid button.pressed').forEach((button) => {
      deactivateButton(button);
      button.classList.remove('pressed');
    });
  }

  /**
   * Maps a keyboard key ('0'-'9', '.', '+', '-', '*', '/', Enter, '=', Backspace, Escape, '%')
   * to its corresponding calculator DOM button element.
   * @param {string} key
   * @returns {HTMLElement | null}
   */
  function getButtonForKey(key) {
    if ((key >= '0' && key <= '9') || key === '.') {
      return document.querySelector(`[data-number="${key}"]`);
    }

    if (Object.prototype.hasOwnProperty.call(KEY_TO_OPERATOR, key)) {
      return document.querySelector(`[data-operator="${KEY_TO_OPERATOR[key]}"]`);
    }

    if (key === 'Enter' || key === '=') {
      return document.querySelector('[data-action="equals"]');
    }

    if (key === 'Backspace') {
      return document.querySelector('[data-action="delete"]');
    }

    if (key === 'Escape') {
      return document.querySelector('[data-action="clear"]');
    }

    if (key === '%') {
      return document.querySelector('[data-action="percent"]');
    }

    return null;
  }

  /**
   * Clears pointer focus from clicked buttons so pressing Enter always evaluates '='.
   * @param {MouseEvent} event
   * @param {HTMLElement} button
   */
  function blurOnPointerClick(event, button) {
    if (event.detail > 0) {
      button.blur();
    }
  }

  /**
   * Dispatches a button data-action value ('clear', 'delete', 'percent', 'equals').
   * @param {string} action
   */
  function handleAction(action) {
    switch (action) {
      case 'clear':
        calculator.clearAll(true);
        break;
      case 'delete':
        calculator.deleteDigit();
        break;
      case 'percent':
        calculator.percent();
        break;
      case 'equals':
        calculator.compute();
        break;
      default:
        break;
    }
  }

  /**
   * Handles keyboard input on document and triggers .active button feedback.
   * Edge cases: ignores Ctrl/Cmd/Alt shortcuts; prevents default on '/', 'Enter',
   * '=', 'Backspace', and 'Escape'; ignores e.repeat for operators, Enter/=, Escape,
   * and '%'; and blurs any focused button on Enter so it cannot re-fire.
   * @param {KeyboardEvent} e
   */
  function handleKeyDown(e) {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) {
      return;
    }

    const { key } = e;
    const isButtonTarget = e.target instanceof HTMLButtonElement;
    const isLinkTarget = e.target instanceof HTMLAnchorElement;
    const isInKeypad = e.target instanceof Node && keypadEl.contains(e.target);

    if (key === 'Tab' && historyPanelEl.classList.contains('open')) {
      const focusables = Array.from(
        historyPanelEl.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])')
      );
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !historyPanelEl.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !historyPanelEl.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
      return;
    }

    if (isLinkTarget && key === 'Enter') {
      return;
    }

    if (isButtonTarget && (key === 'Enter' || key === ' ')) {
      if (isInKeypad) {
        activateButton(e.target);
      }
      return;
    }

    if (key === 'Escape' && !themeMenuEl.hidden) {
      e.preventDefault();
      if (!e.repeat) {
        toggleThemeMenu(false, true);
      }
      return;
    }

    if (key === 'Escape' && historyPanelEl.classList.contains('open')) {
      e.preventDefault();
      if (!e.repeat) {
        toggleHistory(false, true);
      }
      return;
    }

    if (key.toLowerCase() === 'h') {
      e.preventDefault();
      if (!e.repeat) {
        toggleHistory();
      }
      return;
    }

    if (key.toLowerCase() === 't') {
      e.preventDefault();
      if (!e.repeat) {
        toggleThemeMenu();
      }
      return;
    }

    if (key.toLowerCase() === 'd') {
      e.preventDefault();
      if (!e.repeat) {
        toggleFx();
      }
      return;
    }

    if ((key >= '0' && key <= '9') || key === '.') {
      calculator.appendNumber(key);
    } else if (Object.prototype.hasOwnProperty.call(KEY_TO_OPERATOR, key)) {
      if (key === '/') {
        e.preventDefault();
      }
      if (e.repeat) {
        return;
      }
      calculator.chooseOperation(KEY_TO_OPERATOR[key]);
    } else if (key === 'Enter' || key === '=') {
      e.preventDefault();
      if (e.repeat) {
        return;
      }
      if (key === 'Enter' && document.activeElement instanceof HTMLElement && document.activeElement.tagName === 'BUTTON') {
        document.activeElement.blur();
      }
      calculator.compute();
    } else if (key === 'Backspace') {
      e.preventDefault();
      calculator.deleteDigit();
    } else if (key === 'Escape') {
      e.preventDefault();
      if (e.repeat) {
        return;
      }
      calculator.clearAll(true);
    } else if (key === '%') {
      if (e.repeat) {
        return;
      }
      calculator.percent();
    } else {
      return;
    }

    activateButton(getButtonForKey(key));
    calculator.updateDisplay();
  }

  numberButtons.forEach((button) => {
    button.addEventListener('click', (event) => {
      blurOnPointerClick(event, button);
      calculator.appendNumber(button.dataset.number);
      calculator.updateDisplay();
    });
  });

  operatorButtons.forEach((button) => {
    button.addEventListener('click', (event) => {
      blurOnPointerClick(event, button);
      calculator.chooseOperation(button.dataset.operator);
      calculator.updateDisplay();
    });
  });

  actionButtons.forEach((button) => {
    button.addEventListener('click', (event) => {
      blurOnPointerClick(event, button);
      handleAction(button.dataset.action);
      calculator.updateDisplay();
    });
  });

  historyToggleBtn.addEventListener('click', (event) => {
    blurOnPointerClick(event, historyToggleBtn);
    toggleHistory();
  });

  historyCloseBtn.addEventListener('click', (event) => {
    blurOnPointerClick(event, historyCloseBtn);
    toggleHistory(false);
  });

  historyClearBtn.addEventListener('click', (event) => {
    blurOnPointerClick(event, historyClearBtn);
    handleClearHistory();
  });

  historyListEl.addEventListener('click', handleHistoryListClick);
  copyBtn.addEventListener('click', handleCopyClick);

  themeToggleBtn.addEventListener('click', (event) => {
    blurOnPointerClick(event, themeToggleBtn);
    toggleThemeMenu();
  });

  if (fxToggleBtn) {
    fxToggleBtn.addEventListener('click', (event) => {
      blurOnPointerClick(event, fxToggleBtn);
      toggleFx();
    });
  }

  if (calculatorEl) {
    calculatorEl.addEventListener('pointermove', handleCalculatorPointerMove);
    calculatorEl.addEventListener('pointerleave', resetTilt);
  }

  themeOptionBtns.forEach((button) => {
    button.addEventListener('click', (event) => {
      blurOnPointerClick(event, button);
      applyTheme(button.dataset.themeOption, true);
    });
  });

  accentOptionBtns.forEach((button) => {
    button.addEventListener('click', (event) => {
      blurOnPointerClick(event, button);
      applyAccent(button.dataset.accentOption, true);
    });
  });

  if (skipLinkEl) {
    skipLinkEl.addEventListener('click', (event) => {
      const firstKeypadBtn = keypadEl ? keypadEl.querySelector('button') : null;
      if (firstKeypadBtn) {
        event.preventDefault();
        firstKeypadBtn.focus();
      }
    });
  }

  document.addEventListener('click', (event) => {
    if (themeMenuEl.hidden) {
      return;
    }

    if (event.target instanceof Node && (themeMenuEl.contains(event.target) || themeToggleBtn.contains(event.target))) {
      return;
    }

    toggleThemeMenu(false, false);
  });

  document.addEventListener('keydown', handleKeyDown);
  document.addEventListener('keyup', (e) => {
    deactivateButton(getButtonForKey(e.key));
  });
  window.addEventListener('blur', () => {
    clearAllActiveButtons();
    resetTilt();
  });
  applyTheme(getInitialTheme(), false);
  applyAccent(getSavedAccent() || 'purple', false);
  applyFx((getSavedFx() ?? (prefersReducedMotion() ? 'off' : 'on')) === 'on', false);
  initSystemThemeListener();
  loadHistory();
  renderHistory();
  calculator.updateDisplay();
})();
