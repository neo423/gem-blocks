import Phaser from "phaser";
import "./style.css";
import { MATCH3_GAME_CONFIG } from "./game/match3/Match3Scene";
import { formatNumber, formatTime } from "./game/match3/format";
import type { OverlayState } from "./game/match3/types";
import { setUpInstall } from "./pwa";

type UiState = {
  level: number;
  totalScore: number;
  levelScore: number;
  target: number;
  timeLeft: number;
  shufflesLeft: number;
  bestScore: number;
  bestLevel: number;
  progress: number;
  audioEnabled: boolean;
  state: string;
  combo?: number;
  gained?: number;
  specialNotice?: string;
  swapNotice?: string;
};

const ui = {
  level: document.querySelector<HTMLSpanElement>("#ui-level")!,
  score: document.querySelector<HTMLSpanElement>("#ui-score")!,
  targetValue: document.querySelector<HTMLSpanElement>("#ui-target-value")!,
  time: document.querySelector<HTMLSpanElement>("#ui-time")!,
  best: document.querySelector<HTMLSpanElement>("#ui-best")!,
  homeBest: document.querySelector<HTMLElement>("#home-best")!,
  progress: document.querySelector<HTMLDivElement>("#ui-progress")!,
  progressPanel: document.querySelector<HTMLElement>("#progress-panel")!,
  progressTrack: document.querySelector<HTMLElement>(".progress-track")!,
  buddy: document.querySelector<HTMLElement>("#buddy")!,
  buddyText: document.querySelector<HTMLElement>("#buddy-text")!,
  combo: document.querySelector<HTMLDivElement>("#combo-toast")!,
  hint: document.querySelector<HTMLButtonElement>("#hint-btn")!,
  shuffle: document.querySelector<HTMLButtonElement>("#shuffle-btn")!,
  shuffleCount: document.querySelector<HTMLSpanElement>("#shuffle-count")!,
  pause: document.querySelector<HTMLButtonElement>("#pause-btn")!,
  soundToggles: [...document.querySelectorAll<HTMLButtonElement>(".sound-toggle")],
  soundLabel: document.querySelector<HTMLSpanElement>(".sound-label")!,
  overlay: document.querySelector<HTMLDivElement>("#overlay")!,
  overlayTitle: document.querySelector<HTMLHeadingElement>("#overlay-title")!,
  overlayText: document.querySelector<HTMLParagraphElement>("#overlay-text")!,
  overlayFace: document.querySelector<HTMLImageElement>("#overlay-face")!,
  summary: document.querySelector<HTMLElement>("#overlay-summary")!,
  summaryTotal: document.querySelector<HTMLElement>("#summary-total")!,
  summaryLevelScore: document.querySelector<HTMLElement>("#summary-level-score")!,
  summaryCombo: document.querySelector<HTMLElement>("#summary-combo")!,
  newRecord: document.querySelector<HTMLElement>("#new-record")!,
  overlayButton: document.querySelector<HTMLButtonElement>("#overlay-button")!,
  homeButton: document.querySelector<HTMLButtonElement>("#home-button")!,
  restartButton: document.querySelector<HTMLButtonElement>("#restart-button")!,
  rulesButton: document.querySelector<HTMLButtonElement>("#rules-button")!,
  rulesPanel: document.querySelector<HTMLElement>("#rules-panel")!,
  rulesClose: document.querySelector<HTMLButtonElement>("#rules-close")!
};

let overlayMode: OverlayState["mode"] = "menu";
let canContinue = false;
let restartConfirmTimer = 0;
let scoreFrame = 0;
let toastTimer = 0;
let toastPriority = 0;
let buddyNoticeUntil = 0;

const TIPS = [
  "四顆排一線，會變閃電",
  "排成 L 或 T，會變炸彈",
  "五顆排一線，會變星鑽",
  "兩顆特殊寶石交換，威力加倍",
  "卡住了？按提示或洗牌"
];
const SECONDS_PER_TIP = 14;
const FACES: Partial<Record<OverlayState["mode"], string>> = {
  pause: "/assets/faces/dog.webp",
  level: "/assets/faces/ruby-king.webp",
  gameover: "/assets/faces/penguin.webp"
};
// Shown the moment a round ends, so fetch them while the player is still on the menu.
Object.values(FACES).forEach((src) => { new Image().src = src; });

new Phaser.Game(MATCH3_GAME_CONFIG);
setUpInstall();

window.addEventListener("gem-ui", (event) => {
  updateUi((event as CustomEvent<UiState>).detail);
});

window.addEventListener("gem-overlay", (event) => {
  showOverlay((event as CustomEvent<OverlayState>).detail);
});

window.addEventListener("gem-overlay-hide", () => {
  cancelAnimationFrame(scoreFrame);
  ui.overlay.classList.add("hidden");
  clearToast();
});

function bindPressFeedback(button: HTMLButtonElement): void {
  const release = () => button.classList.remove("is-pressed");

  button.addEventListener("pointerdown", () => {
    if (!button.disabled) button.classList.add("is-pressed");
  });
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
  button.addEventListener("pointerleave", release);
}

[ui.hint, ui.shuffle, ui.pause].forEach(bindPressFeedback);

ui.hint.addEventListener("click", () => dispatchAction("hint"));
ui.shuffle.addEventListener("click", () => dispatchAction("shuffle"));
ui.pause.addEventListener("click", () => dispatchAction("pause"));
ui.soundToggles.forEach((button) => button.addEventListener("click", () => dispatchAction("sound")));
ui.homeButton.addEventListener("click", () => dispatchAction("home"));
ui.rulesButton.addEventListener("click", () => {
  ui.rulesPanel.classList.remove("hidden");
  ui.rulesClose.focus({ preventScroll: true });
});
ui.rulesClose.addEventListener("click", closeRules);
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !ui.rulesPanel.classList.contains("hidden")) closeRules();
});
ui.overlayButton.addEventListener("click", () => {
  if (overlayMode === "menu") {
    dispatchAction(canContinue ? "continue" : "start");
    return;
  }
  if (overlayMode === "pause") {
    dispatchAction("resume");
    return;
  }
  if (overlayMode === "level") {
    dispatchAction("next");
    return;
  }
  dispatchAction("retry");
});
ui.restartButton.addEventListener("click", () => {
  // Restarting erases the saved run, so a stray tap must not be enough.
  if (!ui.restartButton.classList.contains("is-confirming")) {
    ui.restartButton.classList.add("is-confirming");
    ui.restartButton.textContent = "進度會清掉，再按一次確定";
    restartConfirmTimer = window.setTimeout(resetRestartButton, 4000);
    return;
  }
  dispatchAction("restart");
});

function resetRestartButton() {
  window.clearTimeout(restartConfirmTimer);
  ui.restartButton.classList.remove("is-confirming");
  ui.restartButton.textContent = "從第 1 關重來";
}

function dispatchAction(action: string) {
  window.dispatchEvent(new CustomEvent("gem-action", { detail: action }));
}

function updateUi(state: UiState) {
  ui.level.textContent = String(state.level);
  ui.score.textContent = formatNumber(state.levelScore);
  ui.targetValue.textContent = formatNumber(state.target);
  ui.time.textContent = formatTime(state.timeLeft);
  ui.time.classList.toggle("low", state.timeLeft <= 15 && state.state === "playing");
  ui.best.textContent = formatNumber(state.bestScore);
  ui.homeBest.classList.toggle("hidden", state.bestScore <= 0);
  ui.progress.style.width = `${Math.round(state.progress * 100)}%`;
  ui.progressTrack.setAttribute("aria-valuemax", String(state.target));
  ui.progressTrack.setAttribute("aria-valuenow", String(Math.min(state.levelScore, state.target)));
  ui.progressTrack.setAttribute("aria-valuetext", `${state.levelScore} / ${state.target}`);
  ui.progressPanel.classList.toggle("is-complete", state.progress >= 1);
  ui.shuffleCount.textContent = String(state.shufflesLeft);
  ui.shuffleCount.classList.toggle("is-empty", state.shufflesLeft <= 0);
  ui.shuffle.setAttribute("aria-label", `洗牌，剩 ${state.shufflesLeft} 次`);
  ui.shuffle.disabled = state.shufflesLeft <= 0 || state.state !== "playing";
  ui.hint.disabled = state.state !== "playing";
  ui.pause.disabled = state.state !== "playing";
  ui.soundLabel.textContent = state.audioEnabled ? "聲音 開" : "聲音 關";
  ui.soundToggles.forEach((button) => {
    button.classList.toggle("off", !state.audioEnabled);
    button.setAttribute("aria-pressed", String(state.audioEnabled));
  });

  if (state.swapNotice) {
    showToast(state.swapNotice, "special", 1300);
  } else if (state.gained) {
    const chained = state.combo && state.combo > 1;
    showToast(chained ? `連鎖 ×${state.combo} +${state.gained}` : `+${state.gained}`,
      chained ? "combo" : "score", chained ? 1000 : 700);
  }
  updateBuddy(state);
}

/** The buddy announces new special gems, then goes back to the most useful tip for the moment. */
function updateBuddy(state: UiState) {
  const now = performance.now();
  if (state.specialNotice) {
    buddyNoticeUntil = now + 4000;
    setBuddyText(state.specialNotice, true);
    return;
  }
  if (now < buddyNoticeUntil && state.progress < 1) {
    return;
  }
  const left = state.target - state.levelScore;
  if (state.progress >= 1) {
    setBuddyText("達標了！", true);
  } else if (state.timeLeft <= 15) {
    setBuddyText("時間快到了，加油！", true);
  } else if (state.progress >= 0.8) {
    setBuddyText(`快到了，再 ${formatNumber(left)} 分！`, true);
  } else {
    const tip = state.level - 1 + Math.floor((150 - state.timeLeft) / SECONDS_PER_TIP);
    setBuddyText(TIPS[tip % TIPS.length], false);
  }
}

function setBuddyText(text: string, excited: boolean) {
  if (ui.buddyText.textContent === text) return;
  ui.buddyText.textContent = text;
  ui.buddy.classList.remove("is-excited");
  if (excited) {
    void ui.buddy.offsetWidth;
    ui.buddy.classList.add("is-excited");
  }
}

function clearToast() {
  window.clearTimeout(toastTimer);
  toastPriority = 0;
  ui.combo.classList.remove("show");
  ui.combo.textContent = "";
}

function showToast(text: string, kind: "special" | "combo" | "score", duration: number) {
  const priority = kind === "special" ? 1 : 0;
  if (priority < toastPriority) return;
  clearToast();
  toastPriority = priority;
  ui.combo.textContent = text;
  ui.combo.dataset.kind = kind;
  ui.combo.style.setProperty("--toast-duration", `${duration}ms`);
  void ui.combo.offsetWidth;
  ui.combo.classList.add("show");
  toastTimer = window.setTimeout(clearToast, duration);
}

function showOverlay(state: OverlayState) {
  cancelAnimationFrame(scoreFrame);
  clearToast();
  buddyNoticeUntil = 0;
  overlayMode = state.mode;
  canContinue = Boolean(state.canContinue);
  resetRestartButton();
  ui.rulesPanel.classList.add("hidden");
  ui.overlay.dataset.mode = state.mode;
  ui.overlayTitle.textContent = state.title;
  ui.overlayText.textContent = state.text;
  const face = FACES[state.mode];
  if (face) ui.overlayFace.src = face;
  const summary = state.mode === "pause" ? undefined : state.summary;
  ui.summary.classList.toggle("hidden", !summary);
  if (summary) {
    ui.summaryTotal.textContent = formatNumber(summary.totalScore);
    ui.summaryCombo.textContent = String(summary.highestCombo);
    ui.newRecord.classList.toggle("hidden", !summary.newBest);
    animateScore(summary.levelScore);
  }
  ui.overlayButton.textContent = state.button;
  ui.overlayButton.disabled = false;
  ui.restartButton.classList.toggle("hidden", !state.canRestart);
  ui.overlay.classList.remove("hidden");
}

function animateScore(score: number) {
  ui.summaryLevelScore.setAttribute("aria-label", `${score} 分`);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    ui.summaryLevelScore.textContent = formatNumber(score);
    return;
  }
  const start = performance.now();
  ui.summaryLevelScore.textContent = "0";
  const tick = (now: number) => {
    const progress = Math.min(1, Math.max(0, now - start) / 650);
    ui.summaryLevelScore.textContent = formatNumber(Math.round(score * (1 - (1 - progress) ** 3)));
    if (progress < 1) scoreFrame = requestAnimationFrame(tick);
  };
  scoreFrame = requestAnimationFrame(tick);
}

function closeRules() {
  ui.rulesPanel.classList.add("hidden");
  ui.rulesButton.focus();
}
