"use strict";

/* ============================================================
   KisCalc — renderer
   ============================================================ */

const expressionEl = document.getElementById("expression");
const resultEl = document.getElementById("result");
const calculatorEl = document.getElementById("calculator");
const sciPadEl = document.getElementById("sciPad");
const angleToggleBtn = document.getElementById("angleToggle");
const memIndicatorEl = document.getElementById("memIndicator");
const modeButtons = Array.from(document.querySelectorAll(".mode-btn"));
const historyListEl = document.getElementById("historyList");
const historyPanel = document.getElementById("historyPanel");
const settingsPanel = document.getElementById("settingsPanel");
const clearHistoryBtn = document.getElementById("clearHistory");
const settingsBtn = document.getElementById("settingsBtn");
const closeSettingsBtn = document.getElementById("closeSettings");
const themeSelect = document.getElementById("themeSelect");
const accentColorInput = document.getElementById("accentColor");
const glassRange = document.getElementById("glassRange");
const glassValue = document.getElementById("glassValue");
const soundToggle = document.getElementById("soundToggle");
const snowToggle = document.getElementById("snowToggle");
const checkUpdatesBtn = document.getElementById("checkUpdates");
const updateStatusEl = document.getElementById("updateStatus");
const updateBanner = document.getElementById("updateBanner");
const updateBannerTitle = document.getElementById("updateBannerTitle");
const updateBannerNote = document.getElementById("updateBannerNote");
const updateDownload = document.getElementById("updateDownload");
const updateDismiss = document.getElementById("updateDismiss");
// PC shell (Electron) exposes the auto-updater bridge; Android WebView exposes KisAndroidUpdater.
const pcUpdater = typeof window.kisUpdater === "object" && window.kisUpdater ? window.kisUpdater : null;
const apkBridge = window.KisAndroidUpdater || null;
const swagThemeGroup = document.getElementById("swagThemeGroup");

const APP_VERSION = "2.0.0";
const DEFAULT_UPDATE_REPO = "kotikbai-maker/kiscalk";

const MAX_LEN = 100;
const MAX_HISTORY = 50;

let current = "";
let lastExpression = "";
let justCalculated = false;

/* easter egg: 2010, equals, equals, equals */
const SWAG_CODE = "2010";
const SWAG_TRIGGER_COUNT = 3;
const SWAG_DURATION = 14000;
let swagStreak = 0;
let swagRunning = false;
let swagFinishTimer = 0;
let swagCleanupTimer = 0;

/* easter egg: 2027, equals, equals, equals */
const HELLO_CODE = "2027";
const HELLO_TRIGGER_COUNT = 3;
const HELLO_DURATION = 15000;
let helloStreak = 0;
let helloRunning = false;
let helloFinishTimer = 0;
let helloCleanupTimer = 0;

/* easter egg: 16, equals x5 -> "Вы точно Миша?" -> birthday show -> cake theme */
const BDAY_CODE = "16";
const BDAY_TRIGGER_COUNT = 5;
const BDAY_DURATION = 12500;
const BDAY_FADE = 520;
let bdayStreak = 0;
let bdayMenuOpen = false;
let bdayRunning = false;
let bdayAskOpenedAt = 0;
let bdayFinishTimer = 0;
let bdayCleanupTimer = 0;

const bdayAskEl = document.getElementById("bdayAsk");
const bdayShowEl = document.getElementById("bdayShow");
const bdayYesBtn = document.getElementById("bdayYes");
const bdayNoBtn = document.getElementById("bdayNo");
const cakeThemeGroup = document.getElementById("cakeThemeGroup");

// One persistent player, preloaded at startup so the track starts the instant
// the third "=" lands instead of waiting on a fresh load.
const swagAudio = new Audio();
swagAudio.preload = "auto";
swagAudio.volume = 1;
swagAudio.src = "swag2010.mp3";
try { swagAudio.load(); } catch { /* src setter already starts loading */ }

function savedGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function savedSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage full or blocked */ }
}
function savedRemove(key) {
  try { localStorage.removeItem(key); } catch { /* ignore */ }
}

function loadHistory() {
  try {
    const raw = JSON.parse(savedGet("kisHistory") || "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item) => item && typeof item.expression === "string" && typeof item.result === "string")
      .slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}
let history = loadHistory();

let angleMode = savedGet("kisAngle") === "rad" ? "rad" : "deg";
let memoryValue = Number(savedGet("kisMemory") || "0");
if (!Number.isFinite(memoryValue)) memoryValue = 0;
let lastAnswer = savedGet("kisLastAnswer") || "0";
if (!Number.isFinite(Number(lastAnswer))) lastAnswer = "0";
let secondActive = false;

/* ---------- math ---------- */

function round12(value) {
  return Number(value.toPrecision(12));
}

function toRadians(angle) {
  return angleMode === "deg" ? (angle * Math.PI) / 180 : angle;
}

function fromRadians(angle) {
  return angleMode === "deg" ? (angle * 180) / Math.PI : angle;
}

function cleanTrig(value) {
  if (!Number.isFinite(value)) throw new Error("Undefined");
  return Math.abs(value) < 1e-12 ? 0 : round12(value);
}

function factorial(n) {
  if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error("Invalid factorial");
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

const FUNCTIONS = new Set([
  "sin", "cos", "tan", "asin", "acos", "atan",
  "sinh", "cosh", "tanh", "asinh", "acosh", "atanh",
  "ln", "log", "sqrt", "cbrt", "abs", "exp",
]);

function applyFunction(name, x) {
  switch (name) {
    case "sin": return cleanTrig(Math.sin(toRadians(x)));
    case "cos": return cleanTrig(Math.cos(toRadians(x)));
    case "tan": {
      const rad = toRadians(x);
      if (Math.abs(Math.cos(rad)) < 1e-12) throw new Error("Undefined");
      return cleanTrig(Math.tan(rad));
    }
    case "asin":
      if (x < -1 || x > 1) throw new Error("Out of domain");
      return round12(fromRadians(Math.asin(x)));
    case "acos":
      if (x < -1 || x > 1) throw new Error("Out of domain");
      return round12(fromRadians(Math.acos(x)));
    case "atan":
      return round12(fromRadians(Math.atan(x)));
    case "sinh": return Math.sinh(x);
    case "cosh": return Math.cosh(x);
    case "tanh": return Math.tanh(x);
    case "asinh": return Math.asinh(x);
    case "acosh":
      if (x < 1) throw new Error("Out of domain");
      return Math.acosh(x);
    case "atanh":
      if (x <= -1 || x >= 1) throw new Error("Out of domain");
      return Math.atanh(x);
    case "ln":
      if (x <= 0) throw new Error("Out of domain");
      return Math.log(x);
    case "log":
      if (x <= 0) throw new Error("Out of domain");
      return Math.log10(x);
    case "sqrt":
      if (x < 0) throw new Error("Out of domain");
      return Math.sqrt(x);
    case "cbrt": return Math.cbrt(x);
    case "abs": return Math.abs(x);
    case "exp": return Math.exp(x);
    default: throw new Error("Unknown function");
  }
}

function tokenizeMath(source) {
  const compact = String(source).replace(/\s+/g, "");
  if (!compact) throw new Error("Empty expression");

  const tokens = [];
  let i = 0;

  while (i < compact.length) {
    const ch = compact[i];

    if (/[0-9.]/.test(ch)) {
      const match = compact.slice(i).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
      if (!match) throw new Error("Invalid number");
      tokens.push({ type: "num", value: Number(match[0]) });
      i += match[0].length;
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      const match = compact.slice(i).match(/^[a-zA-Z]+/);
      const word = match[0].toLowerCase();
      if (word === "mod") {
        tokens.push({ type: "op", value: "mod" });
      } else if (FUNCTIONS.has(word)) {
        tokens.push({ type: "func", value: word });
      } else if (word === "pi") {
        tokens.push({ type: "num", value: Math.PI });
      } else if (word === "e") {
        tokens.push({ type: "num", value: Math.E });
      } else if (word === "ans") {
        tokens.push({ type: "num", value: Number(lastAnswer) || 0 });
      } else {
        throw new Error("Unknown name");
      }
      i += match[0].length;
      continue;
    }

    if (ch === "π") { tokens.push({ type: "num", value: Math.PI }); i++; continue; }
    if (ch === "√") { tokens.push({ type: "func", value: "sqrt" }); i++; continue; }
    if (ch === "∛") { tokens.push({ type: "func", value: "cbrt" }); i++; continue; }
    if (ch === "×") { tokens.push({ type: "op", value: "*" }); i++; continue; }
    if (ch === "÷") { tokens.push({ type: "op", value: "/" }); i++; continue; }
    if (ch === "−") { tokens.push({ type: "op", value: "-" }); i++; continue; }

    if ("+-*/^%!()".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }

    throw new Error("Invalid character");
  }

  return tokens;
}

function calculateMath(source) {
  const tokens = tokenizeMath(source);
  let pos = 0;

  const peek = () => tokens[pos];
  const isOp = (value) => {
    const token = tokens[pos];
    return Boolean(token && token.type === "op" && token.value === value);
  };
  const startsPrimary = (token) => Boolean(
    token && (token.type === "num" || token.type === "func" || (token.type === "op" && token.value === "("))
  );

  function parseExpression() {
    let value = parseTerm().value;
    while (isOp("+") || isOp("-")) {
      const op = tokens[pos++].value;
      const right = parseTerm();
      const delta = right.percent ? value * right.value : right.value;
      value = op === "+" ? value + delta : value - delta;
    }
    return value;
  }

  function parseTerm() {
    let result = parseUnary();
    let value = result.value;
    let percent = result.percent;

    for (;;) {
      if (isOp("*") || isOp("/")) {
        const op = tokens[pos++].value;
        const right = parseUnary();
        if (op === "/" && right.value === 0) throw new Error("Division by zero");
        value = op === "*" ? value * right.value : value / right.value;
        percent = false;
      } else if (isOp("mod")) {
        pos++;
        const right = parseUnary();
        if (right.value === 0) throw new Error("Division by zero");
        value = value % right.value;
        percent = false;
      } else if (startsPrimary(peek())) {
        const right = parseUnary();
        value *= right.value;
        percent = false;
      } else {
        break;
      }
    }

    return { value, percent };
  }

  function parseUnary() {
    if (isOp("-")) {
      pos++;
      const inner = parseUnary();
      return { value: -inner.value, percent: inner.percent };
    }
    if (isOp("+")) {
      pos++;
      return parseUnary();
    }
    return parsePower();
  }

  function parsePower() {
    const base = parsePostfix();
    if (isOp("^")) {
      pos++;
      const exponent = parseUnary();
      const value = Math.pow(base.value, exponent.value);
      if (!Number.isFinite(value)) throw new Error("Invalid power");
      return { value, percent: false };
    }
    return base;
  }

  function parsePostfix() {
    const factor = parsePrimary();
    let value = factor.value;
    let percent = factor.percent;

    for (;;) {
      if (isOp("%")) {
        pos++;
        value /= 100;
        percent = true;
      } else if (isOp("!")) {
        pos++;
        value = factorial(value);
        percent = false;
      } else {
        break;
      }
    }

    return { value, percent };
  }

  function parsePrimary() {
    const token = tokens[pos];
    if (!token) throw new Error("Unexpected end");

    if (token.type === "num") {
      pos++;
      return { value: token.value, percent: false };
    }

    if (token.type === "func") {
      pos++;
      let argument;
      if (isOp("(")) {
        pos++;
        argument = parseExpression();
        if (!isOp(")")) throw new Error("Missing bracket");
        pos++;
      } else {
        argument = parseUnary().value;
      }
      return { value: applyFunction(token.value, argument), percent: false };
    }

    if (isOp("(")) {
      pos++;
      const value = parseExpression();
      if (!isOp(")")) throw new Error("Missing bracket");
      pos++;
      return { value, percent: false };
    }

    throw new Error("Invalid expression");
  }

  const answer = parseExpression();
  if (pos !== tokens.length || !Number.isFinite(answer)) throw new Error("Invalid expression");
  return answer;
}

function balanceParentheses(source) {
  let open = 0;
  for (const ch of source) {
    if (ch === "(") open++;
    else if (ch === ")") open = Math.max(0, open - 1);
  }
  return source + ")".repeat(open);
}

function prettyExpression(source) {
  return String(source).replace(/\*/g, "×").replace(/\//g, "÷");
}

function formatNumber(n) {
  return Number(n.toPrecision(12)).toString();
}

/* ---------- display ---------- */

function updateDisplay() {
  resultEl.classList.remove("is-error");

  if (justCalculated) {
    expressionEl.textContent = lastExpression ? `${prettyExpression(lastExpression)} =` : "";
    resultEl.textContent = current || "0";
    return;
  }

  expressionEl.textContent = prettyExpression(current);

  if (!current) {
    resultEl.textContent = "0";
    return;
  }

  try {
    resultEl.textContent = formatNumber(calculateMath(balanceParentheses(current)));
  } catch {
    resultEl.textContent = current;
  }
}

function updateMemoryIndicator() {
  if (!memIndicatorEl) return;
  const active = memoryValue !== 0;
  memIndicatorEl.classList.toggle("hidden", !active);
  memIndicatorEl.title = active ? `В памяти: ${formatNumber(memoryValue)}` : "Память пуста";
}

function evaluateCurrentValue() {
  if (!current) return 0;
  try {
    return calculateMath(balanceParentheses(current));
  } catch {
    return null;
  }
}

function updateAngleUI() {
  if (!angleToggleBtn) return;
  angleToggleBtn.textContent = angleMode === "deg" ? "DEG" : "RAD";
  angleToggleBtn.title = angleMode === "deg"
    ? "Градусы — нажми, чтобы переключить на радианы"
    : "Радианы — нажми, чтобы переключить на градусы";
}

function updateSciLabels() {
  document.querySelectorAll("#sciPad button[data-alt-value]").forEach((button) => {
    const label = secondActive ? button.dataset.altLabel : button.dataset.label;
    if (label) button.textContent = label;
    button.classList.toggle("is-alt", secondActive);
  });
  const secondBtn = document.getElementById("secondBtn");
  if (secondBtn) {
    secondBtn.classList.toggle("is-active", secondActive);
    secondBtn.setAttribute("aria-pressed", String(secondActive));
  }
}

function setMode(mode, persist = true) {
  const sci = mode === "sci";
  document.body.classList.toggle("sci-mode", sci);
  if (sciPadEl) sciPadEl.classList.toggle("hidden", !sci);
  modeButtons.forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
  });
  if (persist) savedSet("kisMode", mode);
}

const DELETE_TOKENS = [
  "^(-1)", "asinh(", "acosh(", "atanh(", "asin(", "acos(", "atan(", "sinh(", "cosh(", "tanh(",
  "cbrt(", "sin(", "cos(", "tan(", "ln(", "log(", "abs(", "exp(", "10^(", "√(", "ANS", "mod",
].sort((a, b) => b.length - a.length);

function deleteLastToken() {
  const token = DELETE_TOKENS.find((item) => current.endsWith(item));
  if (token) {
    current = current.slice(0, -token.length);
    return;
  }
  current = current.slice(0, -1);
}

function pulseResult() {
  resultEl.classList.remove("pop");
  void resultEl.offsetWidth;
  resultEl.classList.add("pop");
}

/* ---------- history ---------- */

function addHistory(entry) {
  history.unshift(entry);
  history = history.slice(0, MAX_HISTORY);
  savedSet("kisHistory", JSON.stringify(history));
}

function renderHistory() {
  historyListEl.replaceChildren();

  if (!history.length) {
    const empty = document.createElement("div");
    empty.className = "history-empty";
    empty.textContent = "Пока пусто — посчитай что-нибудь";
    historyListEl.appendChild(empty);
    return;
  }

  for (const item of history) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "history-item";
    row.title = "Подставить выражение";

    const expr = document.createElement("span");
    expr.className = "history-expr";
    expr.textContent = prettyExpression(item.expression);

    const res = document.createElement("span");
    res.className = "history-result";
    res.textContent = `= ${item.result}`;

    row.append(expr, res);
    row.addEventListener("click", () => {
      current = item.expression;
      lastExpression = "";
      justCalculated = false;
      updateDisplay();
      pulseResult();
      hidePanel(historyPanel);
      playSound("tap");
    });
    historyListEl.appendChild(row);
  }
}

/* ---------- sound ---------- */

let audioCtx = null;

function playSound(kind = "tap") {
  if (!soundToggle.checked) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;

  if (!audioCtx) {
    try { audioCtx = new AC(); } catch { return; }
  }
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});

  const t = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();

  const isEqual = kind === "equal";
  const isError = kind === "error";
  const base = isEqual ? 720 : isError ? 190 : 520;
  const peak = isEqual ? 1180 : isError ? 120 : 360;
  const dur = isEqual ? 0.24 : isError ? 0.2 : 0.08;
  const level = isEqual ? 0.14 : isError ? 0.12 : 0.09;

  osc.type = isEqual ? "triangle" : "sine";
  osc.frequency.setValueAtTime(base, t);
  osc.frequency.exponentialRampToValueAtTime(peak, t + dur);

  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(level, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
  osc.onended = () => {
    try { osc.disconnect(); gain.disconnect(); } catch { /* already gone */ }
  };
}

/* ---------- birthday show jingle (WebAudio, gated by the sound toggle) ---------- */

let bdayTuneBus = null;
let bdayTuneSources = [];
let bdayTuneCleanup = 0;

function stopBdayTune() {
  clearTimeout(bdayTuneCleanup);
  const bus = bdayTuneBus;
  const sources = bdayTuneSources;
  bdayTuneBus = null;
  bdayTuneSources = [];
  if (!bus || !audioCtx) return;

  const now = audioCtx.currentTime;
  try {
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(Math.max(bus.gain.value, 0.0001), now);
    bus.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
  } catch { /* context closed mid-ramp */ }

  for (const src of sources) {
    try { src.stop(now + 0.22); } catch { /* already stopped */ }
  }
  bdayTuneCleanup = setTimeout(() => {
    for (const src of sources) { try { src.disconnect(); } catch { /* gone */ } }
    try { bus.disconnect(); } catch { /* gone */ }
  }, 380);
}

function scheduleBdayPop(t, bus, level) {
  const frames = Math.floor(audioCtx.sampleRate * 0.36);
  const buffer = audioCtx.createBuffer(1, frames, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    const k = i / frames;
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, 3.2);
  }

  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;
  const band = audioCtx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.setValueAtTime(1900, t);
  band.Q.value = 0.7;
  const noiseGain = audioCtx.createGain();
  noiseGain.gain.setValueAtTime(level, t);
  noise.connect(band);
  band.connect(noiseGain);
  noiseGain.connect(bus);
  noise.start(t);
  bdayTuneSources.push(noise);

  const thump = audioCtx.createOscillator();
  const thumpGain = audioCtx.createGain();
  thump.type = "sine";
  thump.frequency.setValueAtTime(150, t);
  thump.frequency.exponentialRampToValueAtTime(44, t + 0.17);
  thumpGain.gain.setValueAtTime(level * 0.9, t);
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
  thump.connect(thumpGain);
  thumpGain.connect(bus);
  thump.start(t);
  thump.stop(t + 0.26);
  bdayTuneSources.push(thump);
}

function playBdayTune() {
  if (!soundToggle || !soundToggle.checked) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!audioCtx) {
    try { audioCtx = new AC(); } catch { return; }
  }
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  stopBdayTune();

  const now = audioCtx.currentTime;
  const bus = audioCtx.createGain();
  bus.gain.setValueAtTime(0.0001, now);
  bus.gain.exponentialRampToValueAtTime(0.55, now + 0.06);
  bus.connect(audioCtx.destination);
  bdayTuneBus = bus;
  bdayTuneSources = [];

  // "Happy Birthday" in C major, 0.8 s per beat, starts 0.12 s after the show opens.
  const lead = 0.12;
  const beat = 0.8;
  const melody = [
    [67, 0, 0.5], [67, 0.5, 0.5], [69, 1, 1], [67, 2, 1], [72, 3, 1], [71, 4, 1.85],
    [67, 6, 0.5], [67, 6.5, 0.5], [69, 7, 1], [67, 8, 1], [74, 9, 1], [72, 10, 1.85],
    [67, 12, 0.5], [67, 12.5, 0.5], [79, 13, 1], [76, 14, 1], [72, 15, 1], [71, 16, 1], [69, 17, 1.85],
    [77, 19, 0.5], [77, 19.5, 0.5], [76, 20, 1], [72, 21, 1], [74, 22, 1], [72, 23, 1.85],
  ];

  for (const [midi, startBeat, lengthBeats] of melody) {
    const t = now + lead + startBeat * beat;
    const dur = lengthBeats * beat;
    const hz = 440 * Math.pow(2, (midi - 69) / 12);

    const voice = audioCtx.createOscillator();
    voice.type = "triangle";
    voice.frequency.setValueAtTime(hz, t);
    const voiceGain = audioCtx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, t);
    voiceGain.gain.exponentialRampToValueAtTime(0.085, t + 0.012);
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.96);
    voice.connect(voiceGain);
    voiceGain.connect(bus);
    voice.start(t);
    voice.stop(t + dur);
    bdayTuneSources.push(voice);

    const bell = audioCtx.createOscillator();
    bell.type = "sine";
    bell.frequency.setValueAtTime(hz * 2, t);
    const bellGain = audioCtx.createGain();
    bellGain.gain.setValueAtTime(0.0001, t);
    bellGain.gain.exponentialRampToValueAtTime(0.018, t + 0.012);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.7);
    bell.connect(bellGain);
    bellGain.connect(bus);
    bell.start(t);
    bell.stop(t + dur);
    bdayTuneSources.push(bell);
  }

  // Party poppers: on open, when the candles go out, when the title lands.
  scheduleBdayPop(now + lead, bus, 0.42);
  scheduleBdayPop(now + 2.62, bus, 0.34);
  scheduleBdayPop(now + 3.24, bus, 0.4);
}

/* ---------- input ---------- */

function calculate() {
  if (!current) return false;

  const swagCandidate = current === SWAG_CODE;
  const helloCandidate = current === HELLO_CODE;
  const bdayCandidate = current === BDAY_CODE;

  try {
    const source = balanceParentheses(current);
    const answer = formatNumber(calculateMath(source));
    addHistory({ expression: source, result: answer });
    lastExpression = source;
    lastAnswer = answer;
    savedSet("kisLastAnswer", lastAnswer);
    current = answer;
    justCalculated = true;
    renderHistory();
    updateDisplay();
    pulseResult();
    burstFromElement(calculatorEl.querySelector('button[data-action="calculate"]'), 26);

    if (swagCandidate && answer === SWAG_CODE) {
      swagStreak += 1;
      if (swagStreak >= SWAG_TRIGGER_COUNT) {
        swagStreak = 0;
        triggerSwag();
      }
    } else {
      swagStreak = 0;
    }

    if (helloCandidate && answer === HELLO_CODE) {
      helloStreak += 1;
      if (helloStreak >= HELLO_TRIGGER_COUNT) {
        helloStreak = 0;
        if (!swagRunning) triggerHello();
      }
    } else {
      helloStreak = 0;
    }

    if (bdayCandidate && answer === BDAY_CODE) {
      bdayStreak += 1;
      if (bdayStreak >= BDAY_TRIGGER_COUNT) {
        bdayStreak = 0;
        if (!swagRunning && !helloRunning && !bdayRunning) openBdayAsk();
      }
    } else {
      bdayStreak = 0;
    }
    return true;
  } catch {
    swagStreak = 0;
    helloStreak = 0;
    bdayStreak = 0;
    resultEl.textContent = "Ошибка";
    resultEl.classList.add("is-error");
    resultEl.classList.remove("pop", "shake");
    void resultEl.offsetWidth;
    resultEl.classList.add("shake");
    burstFromElement(calculatorEl.querySelector('button[data-action="calculate"]'), 10);
    return false;
  }
}

function handleInput(value, action) {
  if (action === "calculate") return calculate();
  if (action !== "history") {
    swagStreak = 0;
    helloStreak = 0;
    bdayStreak = 0;
  }

  if (action === "clear") {
    current = "";
    lastExpression = "";
    justCalculated = false;
  } else if (action === "delete") {
    if (justCalculated) {
      justCalculated = false;
      lastExpression = "";
    }
    deleteLastToken();
  } else if (action === "history") {
    togglePanel(historyPanel);
    renderHistory();
    return true;
  } else if (action === "second") {
    secondActive = !secondActive;
    updateSciLabels();
    return true;
  } else if (action === "angle") {
    angleMode = angleMode === "deg" ? "rad" : "deg";
    savedSet("kisAngle", angleMode);
    updateAngleUI();
    updateDisplay();
    return true;
  } else if (action === "mc" || action === "ms" || action === "mplus" || action === "mminus" || action === "mr") {
    if (action === "mc") {
      memoryValue = 0;
      savedSet("kisMemory", "0");
      updateMemoryIndicator();
      return true;
    }
    if (action === "mr") {
      if (justCalculated) {
        current = "";
        lastExpression = "";
        justCalculated = false;
      }
      let text = formatNumber(memoryValue);
      if (memoryValue < 0 || /e/i.test(text)) text = `(${text})`;
      if (current.length < MAX_LEN) current += text;
      updateDisplay();
      pulseResult();
      return true;
    }
    const valueNow = evaluateCurrentValue();
    if (valueNow === null) return true;
    if (action === "ms") memoryValue = valueNow;
    else if (action === "mplus") memoryValue += valueNow;
    else if (action === "mminus") memoryValue -= valueNow;
    if (!Number.isFinite(memoryValue)) memoryValue = 0;
    savedSet("kisMemory", String(memoryValue));
    updateMemoryIndicator();
    return true;
  } else if (value !== undefined) {
    if (justCalculated) {
      // After "=" a function wraps the answer: 9 then sin -> sin(9).
      if (value.length > 1 && value.endsWith("(")) {
        current = `${value}${current})`;
        lastExpression = "";
        justCalculated = false;
        updateDisplay();
        return true;
      }
      const startsFresh = /^[0-9.]$/.test(value) || value === "(" || value === "π" || value === "e" || value === "ANS";
      if (startsFresh) current = "";
      lastExpression = "";
      justCalculated = false;
    }
    if (current.length < MAX_LEN) current += value;
  }

  updateDisplay();
  return true;
}

/* ---------- panels ---------- */

function hidePanel(panel) {
  if (panel) panel.classList.add("hidden");
}

function togglePanel(panel) {
  if (!panel) return;
  const willShow = panel.classList.contains("hidden");
  historyPanel.classList.add("hidden");
  settingsPanel.classList.add("hidden");
  if (willShow) panel.classList.remove("hidden");
}

/* ---------- snow + click FX ---------- */

const snowCanvas = document.getElementById("snowCanvas");
const snowCtx = snowCanvas.getContext("2d");
const fxCanvas = document.getElementById("fxCanvas");
const fxCtx = fxCanvas.getContext("2d");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const SPRITE_SIZE = 128;
const TAU = Math.PI * 2;

let snowSprite = null;
let crystalSprite = null;
let viewW = window.innerWidth;
let viewH = window.innerHeight;
let dpr = 1;
let flakes = [];
let sparks = [];
let snowNeedsClear = false;
let fxNeedsClear = false;
let snowEnabled = savedGet("kisSnow") !== "false";
let pointerTarget = 0;
let pointerWind = 0;
let lastTs = performance.now();

function tintColor() {
  const raw = getComputedStyle(document.body).getPropertyValue("--snow-rgb").trim();
  return raw || "238, 242, 255";
}

function buildSnowSprites() {
  const tint = tintColor();

  // soft glowing dot
  snowSprite = document.createElement("canvas");
  snowSprite.width = snowSprite.height = SPRITE_SIZE;
  let ctx = snowSprite.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(${tint}, 1)`);
  g.addColorStop(0.18, `rgba(${tint}, 0.9)`);
  g.addColorStop(0.42, `rgba(${tint}, 0.32)`);
  g.addColorStop(0.72, `rgba(${tint}, 0.07)`);
  g.addColorStop(1, `rgba(${tint}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 64, 0, TAU);
  ctx.fill();

  // six-armed crystal
  crystalSprite = document.createElement("canvas");
  crystalSprite.width = crystalSprite.height = SPRITE_SIZE;
  ctx = crystalSprite.getContext("2d");
  ctx.translate(64, 64);
  ctx.strokeStyle = `rgba(${tint}, 0.95)`;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((Math.PI / 3) * i);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -52);
    ctx.stroke();
    ctx.lineWidth = 2;
    for (const [at, len] of [[26, 12], [40, 9]]) {
      ctx.beginPath();
      ctx.moveTo(0, -at);
      ctx.lineTo(-len, -at - len);
      ctx.moveTo(0, -at);
      ctx.lineTo(len, -at - len);
      ctx.stroke();
    }
    ctx.restore();
  }
  const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
  cg.addColorStop(0, `rgba(${tint}, 0.8)`);
  cg.addColorStop(1, `rgba(${tint}, 0)`);
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, TAU);
  ctx.fill();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

function makeFlake(initial) {
  const depth = 0.25 + Math.random() * 0.75;
  const crystal = Math.random() < 0.2 && depth > 0.35;
  return {
    x: Math.random() * viewW,
    y: initial ? Math.random() * viewH : -30,
    depth,
    radius: crystal ? 3.6 + depth * 4.4 : 1.1 + depth * 2.9,
    speedY: 14 + depth * 52,
    drift: (Math.random() - 0.5) * 18,
    swayAmp: 10 + Math.random() * 22,
    swaySpeed: 0.5 + Math.random() * 1.0,
    phase: Math.random() * TAU,
    alpha: 0.28 + depth * 0.62,
    crystal,
    rot: Math.random() * TAU,
    vrot: (Math.random() - 0.5) * 0.9,
  };
}

function rebuildFlakes() {
  const target = Math.round(Math.min(reduceMotion ? 55 : 170, Math.max(55, (viewW * viewH) / 9500)));
  flakes = [];
  for (let i = 0; i < target; i++) flakes.push(makeFlake(true));
}

function resizeCanvases() {
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 2);

  for (const [canvas, ctx] of [[snowCanvas, snowCtx], [fxCanvas, fxCtx]]) {
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  rebuildFlakes();
}

function drawSnow(now, dt) {
  snowCtx.clearRect(0, 0, viewW, viewH);
  if (!snowSprite || !crystalSprite) return;

  const t = now * 0.001;
  const wind = Math.sin(t * 0.42) * 18 + Math.sin(t * 0.13 + 1.7) * 10 + pointerWind * 16;

  for (const f of flakes) {
    f.phase += f.swaySpeed * dt;
    f.x += (f.drift + wind * f.depth + Math.cos(f.phase) * (6 + f.depth * 16)) * dt;
    f.y += f.speedY * dt;

    if (f.y > viewH + 40) {
      f.y = -30 - Math.random() * 30;
      f.x = Math.random() * viewW;
    }
    if (f.x < -50) f.x = viewW + 40;
    else if (f.x > viewW + 50) f.x = -40;

    if (f.crystal) {
      f.rot += f.vrot * dt;
      const size = f.radius * 8.4;
      snowCtx.save();
      snowCtx.globalAlpha = Math.min(1, f.alpha * 0.9);
      snowCtx.translate(f.x, f.y);
      snowCtx.rotate(f.rot);
      snowCtx.drawImage(crystalSprite, -size / 2, -size / 2, size, size);
      snowCtx.restore();
    } else {
      const size = f.radius * 7.5;
      snowCtx.globalAlpha = f.alpha;
      snowCtx.drawImage(snowSprite, f.x - size / 2, f.y - size / 2, size, size);
    }
  }
  snowCtx.globalAlpha = 1;
}

function hexToRgb(input) {
  const value = String(input || "").trim();
  const match = value.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
  const num = parseInt(hex, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function burstSparks(x, y, count) {
  if (reduceMotion) return;

  const accent = hexToRgb(getComputedStyle(document.body).getPropertyValue("--accent")) || { r: 155, g: 92, b: 255 };
  const light = {
    r: Math.min(255, accent.r + 70),
    g: Math.min(255, accent.g + 70),
    b: Math.min(255, accent.b + 70),
  };
  const palette = [
    `${accent.r},${accent.g},${accent.b}`,
    `${light.r},${light.g},${light.b}`,
    "255,255,255",
  ];

  for (let i = 0; i < count; i++) {
    const angle = Math.random() * TAU;
    const speed = 55 + Math.random() * 230;
    sparks.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 45,
      gravity: 260 + Math.random() * 160,
      drag: 0.985,
      life: 0,
      maxLife: 0.38 + Math.random() * 0.5,
      size: 1.2 + Math.random() * 2.3,
      alpha: 0.7 + Math.random() * 0.3,
      rgb: palette[(Math.random() * palette.length) | 0],
    });
  }
  if (sparks.length > 240) sparks.splice(0, sparks.length - 240);
}

function drawSparks(dt) {
  if (!sparks.length) {
    if (fxNeedsClear) {
      fxCtx.clearRect(0, 0, viewW, viewH);
      fxNeedsClear = false;
    }
    return;
  }

  fxCtx.clearRect(0, 0, viewW, viewH);
  fxNeedsClear = true;
  fxCtx.save();
  fxCtx.globalCompositeOperation = "lighter";

  for (let i = sparks.length - 1; i >= 0; i--) {
    const p = sparks[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      sparks.splice(i, 1);
      continue;
    }

    const drag = Math.pow(p.drag, dt * 60);
    p.vx *= drag;
    p.vy = p.vy * drag + p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.x < -40 || p.x > viewW + 40 || p.y > viewH + 40) continue;

    const k = 1 - p.life / p.maxLife;
    const alpha = Math.min(1, Math.pow(k, 1.6) * p.alpha);
    const r = p.size * (0.35 + 0.65 * k);

    fxCtx.fillStyle = `rgba(${p.rgb}, ${alpha})`;
    fxCtx.beginPath();
    fxCtx.arc(p.x, p.y, r, 0, TAU);
    fxCtx.fill();

    fxCtx.fillStyle = `rgba(${p.rgb}, ${alpha * 0.22})`;
    fxCtx.beginPath();
    fxCtx.arc(p.x, p.y, r * 3, 0, TAU);
    fxCtx.fill();
  }
  fxCtx.restore();
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
  lastTs = now;
  pointerWind += (pointerTarget - pointerWind) * Math.min(1, dt * 2.5);

  if (snowEnabled) {
    drawSnow(now, dt);
    snowNeedsClear = true;
  } else if (snowNeedsClear) {
    snowCtx.clearRect(0, 0, viewW, viewH);
    snowNeedsClear = false;
  }
  drawSparks(dt);
}

/* ---------- ripple + burst helpers ---------- */

function spawnRipple(button, x, y) {
  if (!button || reduceMotion) return;
  const rect = button.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height) * 2.6;
  const ripple = document.createElement("span");
  ripple.className = "ripple";
  ripple.style.width = `${size}px`;
  ripple.style.height = `${size}px`;
  ripple.style.left = `${x - size / 2}px`;
  ripple.style.top = `${y - size / 2}px`;
  button.appendChild(ripple);
  const cleanup = () => ripple.remove();
  ripple.addEventListener("animationend", cleanup, { once: true });
  setTimeout(cleanup, 900);
}

function burstFromElement(button, count) {
  if (!button) return;
  const rect = button.getBoundingClientRect();
  burstSparks(rect.left + rect.width / 2, rect.top + rect.height / 2, count);
}

/* ---------- events ---------- */

document.querySelectorAll("#calculator button, #sciPad button").forEach((button) => {
  button.addEventListener("click", (event) => {
    let value = button.dataset.value;
    const action = button.dataset.action;
    if (secondActive && button.dataset.altValue) {
      value = button.dataset.altValue;
      secondActive = false;
      updateSciLabels();
    }
    const rect = button.getBoundingClientRect();
    let x = rect.width / 2;
    let y = rect.height / 2;

    if (event.detail > 0 && Number.isFinite(event.clientX)) {
      x = event.clientX - rect.left;
      y = event.clientY - rect.top;
    }
    spawnRipple(button, x, y);

    if (action === "history") {
      playSound("tap");
      handleInput(value, action);
      return;
    }

    burstSparks(rect.left + x, rect.top + y, action === "calculate" ? 12 : 10);
    const ok = handleInput(value, action);
    if (!swagRunning) playSound(action === "calculate" ? (ok ? "equal" : "error") : "tap");
  });
});

function findButtonForKey(key) {
  const roots = [calculatorEl, sciPadEl].filter(Boolean);
  const find = (selector) => {
    for (const root of roots) {
      const button = root.querySelector(selector);
      if (button) return button;
    }
    return null;
  };
  if (/^[0-9.]$/.test(key)) return find(`button[data-value="${key}"]`);
  if (/^[+\-*/%^!()]$/.test(key)) return find(`button[data-value="${key}"]`);
  if (key === "Enter" || key === "=") return find('button[data-action="calculate"]');
  if (key === "Backspace") return find('button[data-action="delete"]');
  if (key === "Escape") return find('button[data-action="clear"]');
  return null;
}

document.addEventListener("keydown", (event) => {
  if (document.body.classList.contains("boot-active")) return;
  if (document.body.classList.contains("intro-active")) return;
  if (document.body.classList.contains("swag-active")) return;
  if (document.body.classList.contains("hello-active")) return;
  if (document.body.classList.contains("bday-active")) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  const target = event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return;

  if (event.key === "Escape" && (!historyPanel.classList.contains("hidden") || !settingsPanel.classList.contains("hidden"))) {
    event.preventDefault();
    hidePanel(historyPanel);
    hidePanel(settingsPanel);
    return;
  }

  const active = document.activeElement;
  if (active instanceof HTMLButtonElement && (event.key === "Enter" || event.key === " ")) return;

  const button = findButtonForKey(event.key);
  if (!button) return;
  event.preventDefault();

  const value = button.dataset.value;
  const action = button.dataset.action;

  if (event.repeat) {
    handleInput(value, action);
    return;
  }

  if (button.offsetParent !== null) {
    const rect = button.getBoundingClientRect();
    spawnRipple(button, rect.width / 2, rect.height / 2);
    button.classList.remove("key-flash");
    void button.offsetWidth;
    button.classList.add("key-flash");
    button.addEventListener("animationend", () => button.classList.remove("key-flash"), { once: true });
    burstSparks(rect.left + rect.width / 2, rect.top + rect.height / 2, action === "calculate" ? 12 : 8);
  }

  const ok = handleInput(value, action);
  if (!swagRunning) playSound(action === "calculate" ? (ok ? "equal" : "error") : "tap");
});

modeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    setMode(button.dataset.mode);
    playSound("tap");
  });
});

if (angleToggleBtn) {
  angleToggleBtn.addEventListener("click", () => {
    handleInput(undefined, "angle");
    playSound("tap");
  });
}

settingsBtn.addEventListener("click", () => togglePanel(settingsPanel));
closeSettingsBtn.addEventListener("click", () => hidePanel(settingsPanel));

document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => hidePanel(document.getElementById(button.dataset.close)));
});

clearHistoryBtn.addEventListener("click", () => {
  history = [];
  savedRemove("kisHistory");
  renderHistory();
  playSound("tap");
});

themeSelect.addEventListener("change", (event) => {
  document.body.dataset.theme = event.target.value;
  savedSet("kisTheme", event.target.value);
  buildSnowSprites();
});

accentColorInput.addEventListener("input", (event) => {
  document.documentElement.style.setProperty("--accent", event.target.value);
  savedSet("kisAccent", event.target.value);
});

function applyGlassTransparency(value) {
  const t = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  document.body.style.setProperty("--glass-t", String(t));
  if (t > 0) {
    document.body.dataset.glass = "on";
  } else {
    delete document.body.dataset.glass;
  }
  if (glassRange) {
    glassRange.value = String(t);
    glassRange.style.setProperty("--glass-pct", `${t}%`);
  }
  if (glassValue) glassValue.textContent = `${t}%`;
  savedSet("kisGlass", String(t));
}

if (glassRange) {
  glassRange.addEventListener("input", (event) => {
    applyGlassTransparency(event.target.value);
  });
}

soundToggle.addEventListener("change", () => {
  savedSet("kisSound", String(soundToggle.checked));
  if (soundToggle.checked) playSound("tap");
});

snowToggle.addEventListener("change", () => {
  snowEnabled = snowToggle.checked;
  savedSet("kisSnow", String(snowEnabled));
  snowCanvas.classList.toggle("is-hidden", !snowEnabled);
});

window.addEventListener("pointermove", (event) => {
  pointerTarget = (event.clientX / Math.max(1, viewW) - 0.5) * 2;
});

window.addEventListener("resize", resizeCanvases);

/* ---------- first-launch New Year intro ---------- */

const INTRO_KEY = "kisIntroSeen";

function initIntro() {
  if (savedGet(INTRO_KEY) === "1") return;
  savedSet(INTRO_KEY, "1");
  if (reduceMotion) return;

  const intro = document.getElementById("intro");
  const canvas = document.getElementById("introSnow");
  if (!intro || !canvas) return;
  const ctx = canvas.getContext("2d");

  let w = window.innerWidth;
  let h = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const fit = () => {
    w = window.innerWidth;
    h = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  fit();

  const count = Math.round(Math.min(340, Math.max(150, (w * h) / 2600)));
  const storm = [];
  for (let i = 0; i < count; i++) {
    const depth = 0.3 + Math.random() * 0.7;
    storm.push({
      x: Math.random() * (w + 160) - 80,
      y: Math.random() * h,
      depth,
      r: 1 + depth * 3.4,
      vy: 150 + depth * 330,
      vx: 40 + depth * 120,
      sway: 10 + Math.random() * 30,
      phase: Math.random() * TAU,
      alpha: 0.45 + depth * 0.55,
    });
  }

  let rafId = 0;
  let finishTimer = 0;
  let running = true;
  let last = performance.now();
  let elapsed = 0;

  function drawStorm(now) {
    if (!running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    elapsed += dt;
    const gust = 0.72 + Math.min(1, elapsed / 1.1) * 0.7;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    for (const f of storm) {
      f.phase += dt * (2 + f.depth * 3);
      f.x += (f.vx * gust + Math.sin(f.phase) * f.sway) * dt;
      f.y += f.vy * gust * dt;
      if (f.y > h + 14) {
        f.y = -14;
        f.x = Math.random() * (w + 160) - 120;
      }
      if (f.x > w + 40) f.x = -30;

      ctx.globalAlpha = f.alpha;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, TAU);
      ctx.fill();
      if (f.depth > 0.78) {
        ctx.globalAlpha = f.alpha * 0.22;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * 2.6, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    rafId = requestAnimationFrame(drawStorm);
  }

  const finish = () => {
    if (!running) return;
    running = false;
    cancelAnimationFrame(rafId);
    clearTimeout(finishTimer);
    ctx.clearRect(0, 0, w, h);
    intro.classList.add("intro--out");
    document.body.classList.remove("intro-active");
    intro.removeEventListener("click", finish);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("resize", fit);
    setTimeout(() => {
      intro.classList.add("hidden");
      intro.classList.remove("intro--out");
    }, 780);
  };

  const onKey = (event) => {
    event.preventDefault();
    event.stopPropagation();
    finish();
  };

  intro.classList.remove("hidden", "intro--out");
  document.body.classList.add("intro-active");
  intro.addEventListener("click", finish);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("resize", fit);

  // Hold the CSS timeline until the overlay has actually painted, so slow
  // WebView cold starts don't burn through the intro behind a blank frame.
  const introAnims = intro.getAnimations({ subtree: true });
  for (const anim of introAnims) anim.pause();

  last = performance.now();
  rafId = requestAnimationFrame(drawStorm);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!running) return;
    const now = performance.now();
    for (const anim of introAnims) {
      anim.currentTime = 0;
      anim.play();
    }
    last = now;
    finishTimer = setTimeout(finish, 5400);
  }));
}

/* ---------- easter egg: SWAG 2010 ---------- */

function stopSwagAudio() {
  if (!swagAudio) return;
  try {
    swagAudio.pause();
    swagAudio.currentTime = 0;
  } catch { /* audio element may not be loaded yet */ }
}

function onSwagKey(event) {
  event.preventDefault();
  event.stopPropagation();
  finishSwag();
}

function finishSwag() {
  if (!swagRunning) return;
  swagRunning = false;
  clearTimeout(swagFinishTimer);
  clearTimeout(swagCleanupTimer);
  stopSwagAudio();

  const overlay = document.getElementById("swag");
  if (!overlay) return;
  document.removeEventListener("keydown", onSwagKey, true);
  overlay.removeEventListener("click", finishSwag);
  overlay.classList.add("swag--out");

  swagCleanupTimer = setTimeout(() => {
    overlay.classList.add("hidden");
    overlay.classList.remove("swag--out");
    overlay.setAttribute("aria-hidden", "true");
    document.body.classList.remove("swag-active");
  }, 520);
}

function unlockSwagTheme() {
  savedSet("kisSwagUnlocked", "1");
  if (swagThemeGroup) swagThemeGroup.hidden = false;
}

function triggerSwag() {
  const overlay = document.getElementById("swag");
  if (!overlay || swagRunning) return;

  swagRunning = true;
  swagStreak = 0;
  unlockSwagTheme();
  clearTimeout(swagCleanupTimer);

  // Start the track first, synchronously inside the user gesture.
  try {
    swagAudio.pause();
    swagAudio.currentTime = 0;
    swagAudio.volume = 1;
    const attempt = swagAudio.play();
    if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
  } catch { /* play() rejection is handled by the promise above */ }

  // If a previous fade-out is still on screen, reset it so the show restarts cleanly.
  if (!overlay.classList.contains("hidden")) {
    overlay.classList.add("hidden", "swag--out");
    void overlay.offsetWidth;
  }

  overlay.classList.remove("hidden", "swag--out");
  overlay.setAttribute("aria-hidden", "false");
  document.body.classList.add("swag-active");

  overlay.addEventListener("click", finishSwag);
  document.addEventListener("keydown", onSwagKey, true);
  swagFinishTimer = setTimeout(finishSwag, SWAG_DURATION);
}

/* ---------- easter egg: 2027, hello ---------- */

function onHelloKey(event) {
  event.preventDefault();
  event.stopPropagation();
  finishHello();
}

function finishHello() {
  if (!helloRunning) return;
  helloRunning = false;
  clearTimeout(helloFinishTimer);
  clearTimeout(helloCleanupTimer);

  const overlay = document.getElementById("hello2027");
  if (!overlay) return;
  document.removeEventListener("keydown", onHelloKey, true);
  overlay.removeEventListener("click", finishHello);
  overlay.classList.add("hello2027--out");

  helloCleanupTimer = setTimeout(() => {
    overlay.classList.add("hidden");
    overlay.classList.remove("hello2027--out");
    overlay.setAttribute("aria-hidden", "true");
    document.body.classList.remove("hello-active");
  }, 500);
}

function triggerHello() {
  const overlay = document.getElementById("hello2027");
  if (!overlay || helloRunning) return;

  helloRunning = true;
  helloStreak = 0;
  clearTimeout(helloCleanupTimer);

  // Re-triggering while a previous fade-out is on screen restarts the show.
  if (!overlay.classList.contains("hidden")) {
    overlay.classList.add("hidden", "hello2027--out");
    void overlay.offsetWidth;
  }

  overlay.classList.remove("hidden", "hello2027--out");
  overlay.setAttribute("aria-hidden", "false");
  document.body.classList.add("hello-active");

  overlay.addEventListener("click", finishHello);
  document.addEventListener("keydown", onHelloKey, true);
  helloFinishTimer = setTimeout(finishHello, HELLO_DURATION);
}

/* ---------- easter egg: 16, = x5 -> birthday ---------- */

function unlockCakeTheme() {
  savedSet("kisCakeUnlocked", "1");
  if (cakeThemeGroup) cakeThemeGroup.hidden = false;
}

function activateCakeTheme() {
  unlockCakeTheme();
  document.body.dataset.theme = "cake";
  savedSet("kisTheme", "cake");
  if (themeSelect) themeSelect.value = "cake";
  buildSnowSprites();
}

function onBdayAskKey(event) {
  if (!bdayMenuOpen) return;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeBdayAsk();
    return;
  }
  // The keypress that answered the last "=" must not confirm the dialog.
  if ((event.key === "Enter" || event.key === " ") && performance.now() - bdayAskOpenedAt < 220) {
    event.preventDefault();
    event.stopPropagation();
  }
}

function openBdayAsk() {
  if (!bdayAskEl || bdayMenuOpen || bdayRunning) return;
  bdayMenuOpen = true;
  bdayAskOpenedAt = performance.now();
  clearTimeout(bdayCleanupTimer);
  bdayAskEl.classList.remove("hidden");
  bdayAskEl.setAttribute("aria-hidden", "false");
  document.body.classList.add("bday-active");
  document.addEventListener("keydown", onBdayAskKey, true);
  if (bdayYesBtn) bdayYesBtn.focus({ preventScroll: true });
}

function closeBdayAsk() {
  if (!bdayMenuOpen) return;
  bdayMenuOpen = false;
  document.removeEventListener("keydown", onBdayAskKey, true);
  if (bdayAskEl) {
    bdayAskEl.classList.add("hidden");
    bdayAskEl.setAttribute("aria-hidden", "true");
  }
  if (!bdayRunning) document.body.classList.remove("bday-active");
}

function onBdayKey(event) {
  event.preventDefault();
  event.stopPropagation();
  finishBday();
}

function finishBday() {
  if (!bdayRunning) return;
  bdayRunning = false;
  clearTimeout(bdayFinishTimer);
  clearTimeout(bdayCleanupTimer);
  stopBdayTune();

  // The birthday theme takes over the moment the show ends.
  activateCakeTheme();

  if (!bdayShowEl) {
    document.body.classList.remove("bday-active");
    return;
  }
  document.removeEventListener("keydown", onBdayKey, true);
  bdayShowEl.removeEventListener("click", finishBday);
  bdayShowEl.classList.add("bday--out");

  bdayCleanupTimer = setTimeout(() => {
    bdayShowEl.classList.add("hidden");
    bdayShowEl.classList.remove("bday--out");
    bdayShowEl.setAttribute("aria-hidden", "true");
    document.body.classList.remove("bday-active");
  }, BDAY_FADE);
}

function startBdayShow() {
  if (!bdayShowEl || bdayRunning) return;
  if (bdayMenuOpen) {
    bdayMenuOpen = false;
    document.removeEventListener("keydown", onBdayAskKey, true);
  }
  if (bdayAskEl) {
    bdayAskEl.classList.add("hidden");
    bdayAskEl.setAttribute("aria-hidden", "true");
  }
  if (bdayYesBtn) bdayYesBtn.blur();

  bdayRunning = true;
  bdayStreak = 0;
  unlockCakeTheme();
  clearTimeout(bdayFinishTimer);
  clearTimeout(bdayCleanupTimer);

  // Re-triggering while a fade-out is still on screen restarts the whole show.
  if (!bdayShowEl.classList.contains("hidden")) {
    bdayShowEl.classList.add("hidden", "bday--out");
    void bdayShowEl.offsetWidth;
  }

  bdayShowEl.classList.remove("hidden", "bday--out");
  bdayShowEl.setAttribute("aria-hidden", "false");
  document.body.classList.add("bday-active");

  bdayShowEl.addEventListener("click", finishBday);
  document.addEventListener("keydown", onBdayKey, true);
  bdayFinishTimer = setTimeout(finishBday, BDAY_DURATION);
  playBdayTune();
}

if (bdayYesBtn) bdayYesBtn.addEventListener("click", startBdayShow);
if (bdayNoBtn) bdayNoBtn.addEventListener("click", closeBdayAsk);
if (bdayAskEl) {
  bdayAskEl.addEventListener("click", (event) => {
    if (event.target === bdayAskEl) closeBdayAsk();
  });
}

/* ---------- startup loader ---------- */

function runBoot() {
  const boot = document.getElementById("boot");
  const status = document.getElementById("bootStatus");
  const bar = document.getElementById("bootBar");
  if (!boot || !status || !bar) {
    initIntro();
    return;
  }

  document.body.classList.add("boot-active");
  status.textContent = "Загружаю пасхалки...";
  bar.style.width = "6%";

  const stages = [
    [2000, "Загружаю звуки...", 40],
    [2000, "Загружаю темы...", 76],
    [1000, "Готово!", 100],
  ];
  let index = 0;

  const next = () => {
    if (index >= stages.length) {
      setTimeout(() => {
        boot.classList.add("boot--out");
        document.body.classList.remove("boot-active");
        setTimeout(() => {
          boot.classList.add("hidden");
          boot.classList.remove("boot--out");
          initIntro();
        }, 480);
      }, 650);
      return;
    }
    const [delay, text, width] = stages[index++];
    setTimeout(() => {
      status.textContent = text;
      bar.style.width = width + "%";
      next();
    }, delay);
  };
  next();
}

/* ---------- GitHub release update check ---------- */

function normalizeRepo(raw) {
  let value = String(raw || "").trim();
  value = value
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
  const match = value.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  return match ? `${match[1]}/${match[2]}` : "";
}

function getUpdateRepo() {
  return DEFAULT_UPDATE_REPO;
}

function parseVersion(text) {
  const match = String(text || "").match(/(\d+(?:\.\d+){0,3})/);
  if (!match) return null;
  return match[1].split(".").map((part) => parseInt(part, 10));
}

function compareVersions(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const left = a[i] || 0;
    const right = b[i] || 0;
    if (left !== right) return left > right ? 1 : -1;
  }
  return 0;
}

function pickApkUrl(release) {
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const asset = assets.find((item) => item && typeof item.browser_download_url === "string" && /\.apk(\?|$)/i.test(item.browser_download_url) && /\.apk$/i.test(item.name || item.browser_download_url.split("?")[0]));
  return asset ? asset.browser_download_url : "";
}

function pickDownloadUrl(release) {
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const isAndroid = /Android/i.test(navigator.userAgent || "");
  const findAsset = (re) => assets.find((asset) => asset && typeof asset.browser_download_url === "string" && re.test(asset.name || ""));
  const asset = isAndroid
    ? findAsset(/\.apk$/i)
    : (findAsset(/setup.*\.exe$/i) || findAsset(/\.exe$/i) || findAsset(/\.msi$/i));
  if (asset) return asset.browser_download_url;
  return typeof release.html_url === "string" ? release.html_url : "";
}

function showUpdateBanner(release, versionText) {
  if (!updateBanner) return;
  const name = String(release.name || release.tag_name || `v${versionText}`).replace(/\s+/g, " ").trim();
  const parts = [name];
  if (release.published_at) {
    const date = new Date(release.published_at);
    if (!Number.isNaN(date.getTime())) parts.push(date.toLocaleDateString("ru-RU"));
  }
  updateBannerTitle.textContent = `Доступно обновление ${versionText}`;
  updateBannerNote.textContent = parts.join(" · ");
  const url = pickDownloadUrl(release);
  if (url) {
    updateDownload.href = url;
    updateDownload.classList.remove("hidden");
  } else {
    updateDownload.classList.add("hidden");
  }
  updateBanner.classList.remove("hidden");
}

function hideUpdateBanner() {
  if (updateBanner) updateBanner.classList.add("hidden");
}

let updateCheckBusy = false;

/* ---------- PC auto-update: silent download, then open the installer wizard ---------- */

let pcUpdateState = "idle"; // idle | downloading | ready | installing | error
let pcUpdateInfo = null;
let pcInstallTimer = 0;

function pcErrorText(reason) {
  switch (reason) {
    case "network": return "Нет сети — попробую при следующем запуске.";
    case "not-found": return "Релизы на GitHub не найдены.";
    case "bad-url": return "Ссылка на установщик не подошла.";
    case "too-large":
    case "too-small": return "Файл установщика повреждён.";
    default: return "Не удалось скачать установщик. Нажми «Повторить».";
  }
}

function showPcUpdateBanner(info) {
  if (!updateBanner) return;
  updateBannerTitle.textContent = `Доступно обновление ${info.version}`;
  updateBannerNote.textContent = info.name || "Новая версия KisCalc";
  updateDownload.classList.remove("hidden");
  updateDownload.textContent = "Подготовка…";
  updateBanner.classList.remove("hidden");
}

function setPcReady(auto) {
  pcUpdateState = "ready";
  if (updateBannerTitle) updateBannerTitle.textContent = `Обновление ${pcUpdateInfo.version} готово`;
  if (updateBannerNote) updateBannerNote.textContent = auto ? "Открываю окно установки…" : "Нажми «Установить» — откроется окно установки";
  if (updateDownload) updateDownload.textContent = "Установить";
  if (updateStatusEl) updateStatusEl.textContent = `Обновление ${pcUpdateInfo.version} скачано — можно устанавливать.`;
}

async function runPcInstall() {
  if (!pcUpdater || !pcUpdateInfo || pcUpdateState === "installing") return;
  pcUpdateState = "installing";
  if (updateDownload) updateDownload.textContent = "Установка…";
  if (updateBannerNote) updateBannerNote.textContent = "Открываю установщик…";
  try {
    const res = await pcUpdater.install();
    if (!res || !res.ok) {
      pcUpdateState = "ready";
      if (updateDownload) updateDownload.textContent = "Установить";
      if (updateBannerNote) updateBannerNote.textContent = "Установщик не открылся — нажми «Установить» ещё раз.";
      return;
    }
    if (updateBannerNote) updateBannerNote.textContent = "Установщик открыт — нажми «Установить» в его окне.";
  } catch {
    pcUpdateState = "ready";
    if (updateDownload) updateDownload.textContent = "Установить";
  }
}

async function downloadPcUpdate(info) {
  if (!pcUpdater || !info || !info.url) return;
  clearTimeout(pcInstallTimer);
  pcUpdateState = "downloading";
  if (updateDownload) updateDownload.textContent = "Загрузка…";
  if (updateBannerNote) updateBannerNote.textContent = "Скачиваю установщик…";
  let res;
  try {
    res = await pcUpdater.download({ url: info.url, version: info.version, size: info.size });
  } catch {
    res = { ok: false, reason: "download" };
  }
  if (pcUpdateState !== "downloading") return; // dismissed or superseded while downloading
  if (!res || !res.ok) {
    pcUpdateState = "error";
    if (updateBannerTitle) updateBannerTitle.textContent = `Обновление ${info.version} не скачалось`;
    if (updateBannerNote) updateBannerNote.textContent = pcErrorText(res && res.reason);
    if (updateDownload) updateDownload.textContent = "Повторить";
    if (updateStatusEl) updateStatusEl.textContent = "Не удалось скачать обновление.";
    return;
  }
  setPcReady(true);
  // Download finished on its own -> pop the installer wizard so one click finishes the update.
  pcInstallTimer = setTimeout(() => {
    if (pcUpdateState === "ready") runPcInstall();
  }, 900);
}

async function checkForPcUpdate(manual) {
  if (!pcUpdater) return false;
  if (manual && updateStatusEl) updateStatusEl.textContent = "Проверяю обновления…";
  let res;
  try {
    res = await pcUpdater.check();
  } catch {
    res = { ok: false, reason: "network" };
  }
  if (!res || !res.ok) {
    if (manual && updateStatusEl) {
      updateStatusEl.textContent = res && res.reason === "not-found"
        ? "Релизы на GitHub не найдены."
        : "Не удалось проверить обновления (нет сети).";
    }
    return true;
  }
  const remote = parseVersion(res.version);
  const current = parseVersion(APP_VERSION);
  if (!remote || !current) {
    if (manual && updateStatusEl) updateStatusEl.textContent = "Не удалось определить версию релиза.";
    return true;
  }
  const remoteText = remote.join(".");
  if (compareVersions(remote, current) > 0) {
    if (!manual && savedGet("kisUpdateSkip") === remoteText) return true;
    pcUpdateInfo = res;
    showPcUpdateBanner(res);
    if (manual && updateStatusEl) updateStatusEl.textContent = `Найдено обновление ${remoteText} — скачиваю установщик.`;
    if (res.url) {
      if (res.downloaded) {
        setPcReady(true);
        pcInstallTimer = setTimeout(() => {
          if (pcUpdateState === "ready") runPcInstall();
        }, 700);
      } else {
        downloadPcUpdate(res);
      }
    } else {
      pcUpdateState = "error";
      if (updateBannerNote) updateBannerNote.textContent = "В релизе нет установщика для Windows.";
      if (updateDownload) updateDownload.textContent = "Открыть GitHub";
    }
  } else {
    hideUpdateBanner();
    if (manual && updateStatusEl) updateStatusEl.textContent = `Установлена последняя версия — ${APP_VERSION}.`;
  }
  return true;
}

function initPcUpdater() {
  if (!pcUpdater) return;
  if (typeof pcUpdater.onProgress === "function") {
    pcUpdater.onProgress((data) => {
      if (!data || !pcUpdateInfo || data.version !== pcUpdateInfo.version) return;
      if (pcUpdateState !== "downloading") return;
      if (data.stage === "downloading") {
        const mb = (Number(data.received) / 1048576).toFixed(1);
        const totalMb = Number(data.total) ? ` / ${(Number(data.total) / 1048576).toFixed(1)} МБ` : " МБ";
        if (Number(data.percent) > 0) {
          if (updateBannerNote) updateBannerNote.textContent = `Скачиваю установщик… ${mb}${totalMb}`;
          if (updateDownload) updateDownload.textContent = `${data.percent}%`;
        } else if (updateBannerNote) {
          updateBannerNote.textContent = `Скачиваю установщик… ${mb}${totalMb}`;
        }
      }
    });
  }
  if (updateDownload) {
    updateDownload.addEventListener("click", (event) => {
      if (!pcUpdater) return;
      event.preventDefault();
      if (pcUpdateState === "ready") {
        clearTimeout(pcInstallTimer);
        runPcInstall();
      } else if (pcUpdateState === "error" && pcUpdateInfo && pcUpdateInfo.url) {
        downloadPcUpdate(pcUpdateInfo);
      } else if (pcUpdateState === "error" && pcUpdateInfo && pcUpdateInfo.htmlUrl) {
        window.open(pcUpdateInfo.htmlUrl, "_blank", "noopener");
      }
    });
  }
}

/* ---------- Android auto-update: download APK in-app, then open the system installer ---------- */

let apkUpdateState = "idle"; // idle | downloading | ready | installing | error
let apkUpdateInfo = null;
let apkInstallTimer = 0;
let apkPollTimer = 0;

function stopApkPoll() {
  clearTimeout(apkPollTimer);
  apkPollTimer = 0;
}

function readApkState() {
  if (!apkBridge || typeof apkBridge.getState !== "function") return null;
  try {
    return JSON.parse(apkBridge.getState());
  } catch {
    return null;
  }
}

function apkErrorText(reason) {
  const code = String(reason || "");
  if (code.startsWith("http-")) return `GitHub ответил ошибкой (${code.slice(5)}). Нажми «Повторить».`;
  if (code === "too-large" || code === "too-small" || code === "rename") return "APK скачался повреждённым. Нажми «Повторить».";
  if (code === "bad-url" || code === "bad-version") return "Ссылка на APK в релизе не подошла.";
  if (code === "no-storage") return "На устройстве нет места для APK.";
  return "Не удалось скачать APK. Нажми «Повторить».";
}

function startApkUpdate(info) {
  if (!apkBridge || !info || !info.url) return;
  clearTimeout(apkInstallTimer);
  stopApkPoll();
  apkUpdateInfo = info;
  apkUpdateState = "downloading";
  if (updateBannerTitle) updateBannerTitle.textContent = `Доступно обновление ${info.version}`;
  if (updateBannerNote) updateBannerNote.textContent = "Скачиваю APK…";
  if (updateDownload) {
    updateDownload.classList.remove("hidden");
    updateDownload.textContent = "Загрузка…";
  }
  if (updateBanner) updateBanner.classList.remove("hidden");
  try {
    apkBridge.downloadApk(info.url, info.version);
  } catch {
    apkUpdateState = "error";
    if (updateBannerTitle) updateBannerTitle.textContent = `Обновление ${info.version} не скачалось`;
    if (updateBannerNote) updateBannerNote.textContent = "Мост загрузки недоступен. Нажми «Повторить».";
    if (updateDownload) updateDownload.textContent = "Повторить";
    return;
  }
  apkPollTimer = setTimeout(() => pollApkUpdate(info), 350);
}

function pollApkUpdate(info) {
  if (!apkBridge || !apkUpdateInfo || apkUpdateInfo.version !== info.version) return;
  if (apkUpdateState === "installing") {
    apkPollTimer = setTimeout(() => pollApkUpdate(info), 500);
    return;
  }
  const st = readApkState();
  if (st && st.version && st.version !== info.version) {
    apkPollTimer = setTimeout(() => pollApkUpdate(info), 500);
    return;
  }
  if (st && st.state === "downloading") {
    apkUpdateState = "downloading";
    const mb = (Number(st.received) / 1048576).toFixed(1);
    const totalMb = Number(st.total) ? ` / ${(Number(st.total) / 1048576).toFixed(1)} МБ` : " МБ";
    if (updateBannerNote) updateBannerNote.textContent = `Скачиваю APK… ${mb}${totalMb}`;
    if (updateDownload) updateDownload.textContent = st.percent ? `${st.percent}%` : "Загрузка…";
    apkPollTimer = setTimeout(() => pollApkUpdate(info), 500);
    return;
  }
  if (st && st.state === "ready") {
    apkUpdateState = "ready";
    if (updateBannerTitle) updateBannerTitle.textContent = `Обновление ${info.version} скачано`;
    if (updateBannerNote) updateBannerNote.textContent = "Открываю установщик Android…";
    if (updateDownload) updateDownload.textContent = "Установить";
    if (updateStatusEl) updateStatusEl.textContent = `Обновление ${info.version} скачано — можно устанавливать.`;
    clearTimeout(apkInstallTimer);
    apkInstallTimer = setTimeout(() => {
      if (apkUpdateState === "ready") runApkInstall();
    }, 700);
    return;
  }
  if (st && st.state === "error") {
    stopApkPoll();
    if (st.installable && (st.error === "install" || st.error === "install-permission")) {
      apkUpdateState = "ready";
      if (updateBannerTitle) updateBannerTitle.textContent = `Обновление ${info.version} скачано`;
      if (updateBannerNote) updateBannerNote.textContent = "Нажми «Установить» — откроется окно установки Android";
      if (updateDownload) updateDownload.textContent = "Установить";
    } else {
      apkUpdateState = "error";
      if (updateBannerTitle) updateBannerTitle.textContent = `Обновление ${info.version} не скачалось`;
      if (updateBannerNote) updateBannerNote.textContent = apkErrorText(st.error);
      if (updateDownload) updateDownload.textContent = "Повторить";
      if (updateStatusEl) updateStatusEl.textContent = "Не удалось скачать APK.";
    }
    return;
  }
  apkPollTimer = setTimeout(() => pollApkUpdate(info), 500);
}

function runApkInstall() {
  if (!apkBridge || !apkUpdateInfo || apkUpdateState === "installing") return;
  apkUpdateState = "installing";
  if (updateBannerNote) updateBannerNote.textContent = "Подтверди установку в окне Android";
  if (updateDownload) updateDownload.textContent = "Установить";
  try {
    apkBridge.installApk();
  } catch {
    apkUpdateState = "ready";
    if (updateBannerNote) updateBannerNote.textContent = "Нажми «Установить» — откроется окно установки Android";
    return;
  }
  // If the user cancels the system dialog, leave the button usable.
  clearTimeout(apkInstallTimer);
  apkInstallTimer = setTimeout(() => {
    if (apkUpdateState !== "installing") return;
    apkUpdateState = "ready";
    if (updateBannerNote) updateBannerNote.textContent = "Нажми «Установить», если окно установки закрылось";
  }, 5000);
}

function initAndroidUpdater() {
  if (!apkBridge || !updateDownload) return;
  updateDownload.addEventListener("click", (event) => {
    if (!apkBridge) return;
    event.preventDefault();
    if (apkUpdateState === "ready") {
      clearTimeout(apkInstallTimer);
      runApkInstall();
    } else if (apkUpdateState === "error" && apkUpdateInfo) {
      startApkUpdate(apkUpdateInfo);
    }
  });
}

async function checkForUpdates(manual = false) {
  if (pcUpdater) {
    if (updateCheckBusy) return;
    updateCheckBusy = true;
    try {
      await checkForPcUpdate(manual);
    } finally {
      updateCheckBusy = false;
    }
    return;
  }
  const repo = getUpdateRepo();
  if (!repo) {
    if (manual && updateStatusEl) updateStatusEl.textContent = "Укажи репозиторий в формате owner/repo.";
    return;
  }
  if (updateCheckBusy) return;
  updateCheckBusy = true;
  if (manual && updateStatusEl) updateStatusEl.textContent = "Проверяю GitHub...";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: "application/vnd.github+json" },
      cache: "no-store",
      signal: controller.signal,
    });
    if (res.status === 404) {
      if (manual && updateStatusEl) updateStatusEl.textContent = "Релизы не найдены. Проверь имя репозитория.";
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const release = await res.json();
    const remote = parseVersion(`${release.tag_name || ""} ${release.name || ""}`);
    const current = parseVersion(APP_VERSION);
    if (!remote || !current) {
      if (manual && updateStatusEl) updateStatusEl.textContent = "Не удалось определить версию релиза.";
      return;
    }
    const remoteText = remote.join(".");
    if (compareVersions(remote, current) > 0) {
      const apkUrl = pickApkUrl(release);
      const skipped = !manual && savedGet("kisUpdateSkip") === remoteText;
      if (apkBridge && apkUrl) {
        if (!skipped) startApkUpdate({ version: remoteText, url: apkUrl });
        if (manual && updateStatusEl) updateStatusEl.textContent = `Найдено обновление ${remoteText} — скачиваю APK.`;
        return;
      }
      if (!skipped) showUpdateBanner(release, remoteText);
      if (manual && updateStatusEl) updateStatusEl.textContent = `Доступно обновление ${remoteText} (установлена ${APP_VERSION}).`;
    } else {
      hideUpdateBanner();
      if (manual && updateStatusEl) updateStatusEl.textContent = `Установлена последняя версия — ${APP_VERSION}.`;
    }
  } catch (error) {
    if (manual && updateStatusEl) {
      updateStatusEl.textContent = error && error.name === "AbortError"
        ? "GitHub не отвечает. Попробуй позже."
        : "Не удалось проверить обновления (нет сети или лимит GitHub).";
    }
  } finally {
    clearTimeout(timer);
    updateCheckBusy = false;
  }
}

function initUpdates() {
  if (updateStatusEl) updateStatusEl.textContent = `Версия ${APP_VERSION}`;
  initPcUpdater();
  initAndroidUpdater();
  if (updateDismiss) {
    updateDismiss.addEventListener("click", () => {
      const match = (updateBannerTitle.textContent || "").match(/(\d+(?:\.\d+)+)/);
      if (match) savedSet("kisUpdateSkip", match[1]);
      clearTimeout(pcInstallTimer);
      if (pcUpdateState === "downloading" || pcUpdateState === "ready") pcUpdateState = "idle";
      clearTimeout(apkInstallTimer);
      stopApkPoll();
      if (apkUpdateState === "downloading" || apkUpdateState === "ready" || apkUpdateState === "installing") apkUpdateState = "idle";
      hideUpdateBanner();
    });
  }
  if (checkUpdatesBtn) checkUpdatesBtn.addEventListener("click", () => checkForUpdates(true));
  setTimeout(() => checkForUpdates(false), 1800);
}

/* ---------- new year countdown (local midnight, timezone auto) ---------- */

const NY_TARGET = new Date(2027, 0, 1, 0, 0, 0, 0);
const NY_YEAR_START = new Date(2026, 0, 1, 0, 0, 0, 0);

const nyxEl = document.getElementById("nyx");
const nyxTitleText = document.getElementById("nyxTitleText");
const nyxTz = document.getElementById("nyxTz");
const nyxDays = document.getElementById("nyxDays");
const nyxHours = document.getElementById("nyxHours");
const nyxMins = document.getElementById("nyxMins");
const nyxSecs = document.getElementById("nyxSecs");
const nyxDaysU = document.getElementById("nyxDaysU");
const nyxHoursU = document.getElementById("nyxHoursU");
const nyxMinsU = document.getElementById("nyxMinsU");
const nyxSecsU = document.getElementById("nyxSecsU");
const nyxFill = document.getElementById("nyxFill");
const nyxNote = document.getElementById("nyxNote");
const nyxPct = document.getElementById("nyxPct");
let nyxTimer = 0;

function nyxPad(n) {
  return String(n).padStart(2, "0");
}

function nyxPlural(n, forms) {
  const rest = Math.abs(n) % 100;
  const last = rest % 10;
  if (rest > 10 && rest < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

function nyxZoneLabel() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const offset = -NY_TARGET.getTimezoneOffset();
    const sign = offset >= 0 ? "+" : "−";
    const abs = Math.abs(offset);
    const clock = `UTC${sign}${nyxPad(Math.floor(abs / 60))}:${nyxPad(abs % 60)}`;
    if (!zone) return clock;
    return `${clock} · ${zone.replace(/_/g, " ")}`;
  } catch {
    return "местное время";
  }
}

function tickNyx() {
  if (!nyxEl) return;
  clearTimeout(nyxTimer);

  const now = Date.now();
  const left = NY_TARGET.getTime() - now;
  const done = left <= 0;
  const totalSec = done ? 0 : Math.floor(left / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  nyxDays.textContent = nyxPad(days);
  nyxHours.textContent = nyxPad(hours);
  nyxMins.textContent = nyxPad(mins);
  nyxSecs.textContent = nyxPad(secs);
  nyxDaysU.textContent = nyxPlural(days, ["день", "дня", "дней"]);
  nyxHoursU.textContent = nyxPlural(hours, ["час", "часа", "часов"]);
  nyxMinsU.textContent = nyxPlural(mins, ["минута", "минуты", "минут"]);
  nyxSecsU.textContent = nyxPlural(secs, ["секунда", "секунды", "секунд"]);

  const span = NY_TARGET.getTime() - NY_YEAR_START.getTime();
  const passed = Math.min(1, Math.max(0, (Math.min(now, NY_TARGET.getTime()) - NY_YEAR_START.getTime()) / span));
  nyxFill.style.width = (passed * 100).toFixed(2) + "%";
  nyxPct.textContent = done ? "100%" : `${Math.floor(passed * 100)}%`;

  nyxEl.classList.toggle("is-done", done);
  if (nyxTitleText) nyxTitleText.textContent = done ? "С Новым 2027 годом!" : "До Нового года";
  if (nyxNote) {
    nyxNote.textContent = done
      ? "Праздник наступил — загадывай желание"
      : "До 1 января 2027, 00:00 по местному времени";
  }

  if (!done) nyxTimer = setTimeout(tickNyx, 1000 - (Date.now() % 1000) + 25);
}

function initCountdown() {
  if (!nyxEl) return;
  if (nyxTz) nyxTz.textContent = nyxZoneLabel();
  tickNyx();
}

/* ---------- init ---------- */

const THEMES = ["dark", "midnight", "light", "ny-garland", "ny-santa", "ny-tree", "swag", "cake"];
const storedTheme = savedGet("kisTheme");
const initialTheme = THEMES.includes(storedTheme) ? storedTheme : "dark";
document.body.dataset.theme = initialTheme;
themeSelect.value = initialTheme;
if (savedGet("kisSwagUnlocked") === "1") unlockSwagTheme();
if (savedGet("kisCakeUnlocked") === "1" || storedTheme === "cake") unlockCakeTheme();

const savedAccent = savedGet("kisAccent") || "#9b5cff";
document.documentElement.style.setProperty("--accent", savedAccent);
accentColorInput.value = savedAccent;

const savedGlass = savedGet("kisGlass");
const initialGlass = savedGlass === null ? 35 : Number(savedGlass);
applyGlassTransparency(Number.isFinite(initialGlass) ? initialGlass : 35);

soundToggle.checked = savedGet("kisSound") !== "false";
snowToggle.checked = snowEnabled;
snowCanvas.classList.toggle("is-hidden", !snowEnabled);

resizeCanvases();
buildSnowSprites();
renderHistory();
updateDisplay();
updateAngleUI();
updateMemoryIndicator();
updateSciLabels();
setMode(savedGet("kisMode") === "sci" ? "sci" : "basic", false);
initUpdates();
initCountdown();
runBoot();
lastTs = performance.now();
requestAnimationFrame(frame);

