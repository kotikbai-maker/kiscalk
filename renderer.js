const expression = document.getElementById("expression");
const result = document.getElementById("result");
let current = "";
let history = JSON.parse(localStorage.getItem("kisHistory") || "[]");

function calculateMath(source) {
  const compact = source.replace(/\s/g, "");
  const tokens = compact.match(/\d*\.?\d+|[+\-*/()%]/g);
  if (!tokens || tokens.join("") !== compact) throw Error("Invalid expression");
  let pos = 0;

  function parseExpression() {
    let value = parseTerm();
    while (tokens[pos] === "+" || tokens[pos] === "-") {
      const op = tokens[pos++];
      const right = parseTerm();
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }

  function parseTerm() {
    let value = parseFactor();
    while (tokens[pos] === "*" || tokens[pos] === "/") {
      const op = tokens[pos++];
      const right = parseFactor();
      if (op === "/" && right === 0) throw Error("Division by zero");
      value = op === "*" ? value * right : value / right;
    }
    return value;
  }

  function parseFactor() {
    if (tokens[pos] === "-") { pos++; return -parseFactor(); }
    if (tokens[pos] === "+") { pos++; return parseFactor(); }

    let value;
    if (tokens[pos] === "(") {
      pos++;
      value = parseExpression();
      if (tokens[pos++] !== ")") throw Error("Missing bracket");
    } else {
      const token = tokens[pos++];
      if (!token || !/^\d*\.?\d+$/.test(token)) throw Error("Invalid number");
      value = Number(token);
    }
    if (tokens[pos] === "%") { pos++; value /= 100; }
    return value;
  }

  const answer = parseExpression();
  if (pos !== tokens.length || !Number.isFinite(answer)) throw Error("Invalid expression");
  return answer;
}

function formatNumber(number) {
  return Number(number.toPrecision(12)).toString();
}

function updateDisplay() {
  expression.textContent = current;
  result.textContent = current || "0";
  if (!current) return;
  try { result.textContent = formatNumber(calculateMath(current)); }
  catch { /* Пока выражение не завершено, оставляем предыдущий текст ввода. */ }
}

function addHistory(item) {
  history.unshift(item);
  history = history.slice(0, 50);
  localStorage.setItem("kisHistory", JSON.stringify(history));
}

function renderHistory() {
  const list = document.getElementById("historyList");
  list.replaceChildren();
  history.forEach(item => {
    const div = document.createElement("div");
    div.className = "history-item";
    div.textContent = `${item.expression} = ${item.result}`;
    list.appendChild(div);
  });
}

function playSound() {
  if (!document.getElementById("soundToggle").checked) return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;
  const audio = new AudioContextClass();
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.frequency.value = 600;
  gain.gain.value = 0.035;
  oscillator.connect(gain);
  gain.connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.045);
  oscillator.onended = () => audio.close();
}

function calculate() {
  if (!current) return;
  try {
    const answer = formatNumber(calculateMath(current));
    addHistory({ expression: current, result: answer });
    current = answer;
    renderHistory();
    updateDisplay();
  } catch {
    result.textContent = "Ошибка";
  }
}

document.querySelectorAll(".calculator button").forEach(button => {
  button.addEventListener("click", () => {
    playSound();
    const value = button.dataset.value;
    const action = button.dataset.action;

    if (action === "clear") current = "";
    else if (action === "delete") current = current.slice(0, -1);
    else if (action === "calculate") { calculate(); return; }
    else if (action === "history") {
      document.getElementById("historyPanel").classList.toggle("hidden");
      renderHistory();
      return;
    } else if (value !== undefined && current.length < 50) current += value;

    updateDisplay();
  });
});

document.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^[0-9.+\-*/()%]$/.test(event.key)) {
    if (current.length < 50) current += event.key;
    updateDisplay();
  } else if (event.key === "Backspace") {
    current = current.slice(0, -1);
    updateDisplay();
  } else if (event.key === "Enter" || event.key === "=") {
    event.preventDefault();
    calculate();
  } else if (event.key === "Escape") {
    current = "";
    updateDisplay();
  }
});

document.getElementById("clearHistory").addEventListener("click", () => {
  history = [];
  localStorage.removeItem("kisHistory");
  renderHistory();
});

document.getElementById("settingsBtn").addEventListener("click", () => {
  document.getElementById("settingsPanel").classList.toggle("hidden");
});

document.getElementById("closeSettings").addEventListener("click", () => {
  document.getElementById("settingsPanel").classList.add("hidden");
});

document.querySelectorAll("[data-close]").forEach(button => {
  button.addEventListener("click", () => {
    document.getElementById(button.dataset.close).classList.add("hidden");
  });
});

document.getElementById("themeSelect").addEventListener("change", event => {
  document.body.dataset.theme = event.target.value;
  localStorage.setItem("kisTheme", event.target.value);
});

document.getElementById("accentColor").addEventListener("input", event => {
  document.documentElement.style.setProperty("--accent", event.target.value);
  localStorage.setItem("kisAccent", event.target.value);
});

document.getElementById("soundToggle").checked =
  localStorage.getItem("kisSound") !== "false";
document.getElementById("soundToggle").addEventListener("change", event => {
  localStorage.setItem("kisSound", String(event.target.checked));
});

document.body.dataset.theme = localStorage.getItem("kisTheme") || "dark";
document.getElementById("themeSelect").value = document.body.dataset.theme;
const savedAccent = localStorage.getItem("kisAccent") || "#9b5cff";
document.documentElement.style.setProperty("--accent", savedAccent);
document.getElementById("accentColor").value = savedAccent;

renderHistory();
updateDisplay();
