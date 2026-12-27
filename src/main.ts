import Phaser from "phaser";
import "./style.css";
import { MATCH3_GAME_CONFIG } from "./game/match3/Match3Scene";
import { formatNumber } from "./game/match3/format";
import { goalAmount, goalName, goalsMet, goalTask, LEVELS } from "./game/match3/levels";
import type { GoalProgress, OverlayState, UiAction, UiState } from "./game/match3/types";
import { element, goalIcon, starIcon } from "./goalView";
import { createMap } from "./map";
import { setUpInstall } from "./pwa";

const ui = {
  level: document.querySelector<HTMLSpanElement>("#ui-level")!,
  moves: document.querySelector<HTMLSpanElement>("#ui-moves")!,
  movesWell: document.querySelector<HTMLElement>("#moves-well")!,
  goals: document.querySelector<HTMLUListElement>("#ui-goals")!,
  progress: document.querySelector<HTMLDivElement>("#ui-progress")!,
  progressTrack: document.querySelector<HTMLElement>(".progress-track")!,
  progressStars: document.querySelector<HTMLElement>("#ui-stars")!,
  homeStars: document.querySelector<HTMLElement>("#home-stars")!,
  starTotal: document.querySelector<HTMLElement>("#ui-star-total")!,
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
  overlayStars: document.querySelector<HTMLElement>("#overlay-stars")!,
  overlayGoals: document.querySelector<HTMLUListElement>("#overlay-goals")!,
  overlayTip: document.querySelector<HTMLElement>("#overlay-tip")!,
  result: document.querySelector<HTMLElement>("#overlay-result")!,
  resultScore: document.querySelector<HTMLElement>("#result-score")!,
  resultNote: document.querySelector<HTMLElement>("#result-note")!,
  newRecord: document.querySelector<HTMLElement>("#new-record")!,
  overlayButton: document.querySelector<HTMLButtonElement>("#overlay-button")!,
  homeButton: document.querySelector<HTMLButtonElement>("#home-button")!,
  replayButton: document.querySelector<HTMLButtonElement>("#replay-button")!,
  mapButton: document.querySelector<HTMLButtonElement>("#map-button")!,
  mapPlay: document.querySelector<HTMLButtonElement>("#map-play")!,
  mapScroll: document.querySelector<HTMLElement>("#map-scroll")!,
  mapStarTotal: document.querySelector<HTMLElement>("#map-star-total")!,
  rulesButton: document.querySelector<HTMLButtonElement>("#rules-button")!,
  rulesPanel: document.querySelector<HTMLElement>("#rules-panel")!,
  rulesClose: document.querySelector<HTMLButtonElement>("#rules-close")!
};

let overlay: OverlayState | undefined;
let shownGoalsLevel = 0;
let scoreFrame = 0;
let toastTimer = 0;
let toastPriority = 0;
let buddyNoticeUntil = 0;

const TIPS = [
  "四顆排一線，會變閃電",
  "點一下引爆，也算一步",
  "排成 L 或 T，會變炸彈",
  "五顆排一線，會變星鑽",
  "兩顆特殊寶石交換，威力加倍",
  "卡住了？按提示或洗牌"
];
const ICE_TIP = "在冰塊旁邊消除，冰就會碎";
const MOVES_PER_TIP = 3;
const LOW_MOVES = 5;
const MAX_STARS = LEVELS.length * 3;
const FACES: Partial<Record<OverlayState["mode"], string>> = {
  goal: "/assets/faces/dog.webp",
  pause: "/assets/faces/dog.webp",
  level: "/assets/faces/ruby-king.webp",
  gameover: "/assets/faces/penguin.webp"
};
// Shown the moment a round ends, so fetch them while the player is still on the menu.
Object.values(FACES).forEach((src) => { new Image().src = src; });

new Phaser.Game(MATCH3_GAME_CONFIG);
setUpInstall();
const drawMap = createMap(ui.mapScroll, (level) => dispatchAction("goal", level));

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
ui.mapButton.addEventListener("click", () => dispatchAction("map"));
ui.replayButton.addEventListener("click", () => dispatchAction("play"));
ui.rulesButton.addEventListener("click", () => {
  ui.rulesPanel.classList.remove("hidden");
  ui.rulesClose.focus({ preventScroll: true });
});
ui.rulesClose.addEventListener("click", closeRules);
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !ui.rulesPanel.classList.contains("hidden")) closeRules();
});
[ui.overlayButton, ui.mapPlay].forEach((button) => button.addEventListener("click", () => {
  if (overlay) dispatchAction(overlay.action, overlay.level);
}));

function dispatchAction(action: UiAction, level?: number) {
  window.dispatchEvent(new CustomEvent("gem-action", { detail: { action, level } }));
}

function updateUi(state: UiState) {
  const isReady = state.state === "playing";
  ui.level.textContent = String(state.level);
  ui.moves.textContent = String(state.movesLeft);
  ui.movesWell.classList.toggle("is-low", state.movesLeft <= LOW_MOVES);
  updateGoals(state.level, state.goals);
  updateStars(state.score, state.starScores);
  ui.shuffleCount.textContent = String(state.shufflesLeft);
  ui.shuffleCount.classList.toggle("is-empty", state.shufflesLeft <= 0);
  ui.shuffle.setAttribute("aria-label", `洗牌，剩 ${state.shufflesLeft} 次`);
  ui.shuffle.disabled = state.shufflesLeft <= 0 || !isReady;
  ui.hint.disabled = !isReady;
  ui.pause.disabled = !isReady;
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

function updateGoals(level: number, goals: GoalProgress[]) {
  if (level !== shownGoalsLevel) {
    shownGoalsLevel = level;
    ui.goals.classList.toggle("is-crowded", goals.length > 2);
    ui.goals.replaceChildren(...goals.map(({ goal }) => {
      const item = element("li", "hud-target");
      item.append(goalIcon(goal), element("strong"));
      return item;
    }));
  }
  goals.forEach(({ goal, left }, index) => {
    const item = ui.goals.children[index];
    const count = item.querySelector("strong")!;
    const text = left > 0 ? formatNumber(left) : "✓";
    item.setAttribute("aria-label", left > 0 ? `還差 ${goalAmount(goal, left)}` : `${goalName(goal)}完成`);
    item.classList.toggle("is-done", left === 0);
    if (count.textContent === text) return;
    count.textContent = text;
    item.classList.remove("is-bumped");
    void ui.goals.offsetWidth;
    item.classList.add("is-bumped");
  });
}

/** The bar runs a little past the third star so the star itself stays inside the track. */
function updateStars(score: number, starScores: number[]) {
  const full = starScores[2] / 0.94;
  const percent = Math.min(100, (score / full) * 100);
  ui.progress.style.width = `${percent}%`;
  ui.progressTrack.setAttribute("aria-valuenow", String(Math.round(percent)));
  ui.progressTrack.setAttribute("aria-valuetext", `${formatNumber(score)} 分`);
  if (ui.progressStars.childElementCount === 0) {
    ui.progressStars.append(...starScores.map(() => starIcon(false)));
  }
  starScores.forEach((needed, index) => {
    const star = ui.progressStars.children[index] as SVGElement;
    star.style.left = `${(needed / full) * 100}%`;
    star.classList.toggle("is-on", score >= needed);
  });
}

/** The buddy announces new special gems, then goes back to the most useful tip for the moment. */
function updateBuddy(state: UiState) {
  const now = performance.now();
  if (state.specialNotice) {
    buddyNoticeUntil = now + 4000;
    setBuddyText(state.specialNotice, true);
    return;
  }
  if (now < buddyNoticeUntil) {
    return;
  }
  const missing = state.goals.filter(({ left }) => left > 0);
  const [last] = missing;
  if (goalsMet(state.goals.map(({ left }) => left))) {
    setBuddyText("目標達成！", true);
  } else if (missing.length === 1 && last.left <= (last.goal.kind === "score" ? 300 : 5)) {
    setBuddyText(`只差 ${goalAmount(last.goal, last.left)}！`, true);
  } else if (state.movesLeft <= LOW_MOVES) {
    setBuddyText(`剩 ${state.movesLeft} 步，加油！`, true);
  } else {
    const hasIce = missing.some(({ goal }) => goal.kind === "ice");
    const tips = hasIce ? [ICE_TIP, ...TIPS] : TIPS;
    const used = Math.floor((LEVELS[state.level - 1].moves - state.movesLeft) / MOVES_PER_TIP);
    setBuddyText(tips[(used + (hasIce ? 0 : state.level - 1)) % tips.length], false);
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
  overlay = state;
  const { mode, goals, result } = state;
  const starTotal = state.stars.reduce((sum, stars) => sum + stars, 0);
  ui.rulesPanel.classList.add("hidden");
  ui.overlay.dataset.mode = mode;
  ui.overlay.classList.remove("hidden");
  ui.overlay.scrollTop = 0;
  ui.homeStars.classList.toggle("hidden", starTotal === 0);
  ui.starTotal.textContent = String(starTotal);
  ui.overlayTitle.textContent = state.title;
  ui.overlayText.textContent = state.text;
  const face = FACES[mode];
  if (face) ui.overlayFace.src = face;
  ui.overlayButton.textContent = state.button;
  ui.overlayButton.disabled = false;
  ui.replayButton.textContent = mode === "pause" ? "重玩這關" : "再玩一次";

  ui.overlayGoals.classList.toggle("hidden", !goals);
  ui.overlayGoals.replaceChildren(...(goals ?? []).map(mode === "goal" ? goalTile : goalRow));
  ui.overlayTip.classList.toggle("hidden", mode !== "goal" || !goals?.some(({ goal }) => goal.kind === "ice"));

  ui.overlayStars.classList.toggle("hidden", !result);
  ui.result.classList.toggle("hidden", !result);
  if (result) {
    ui.overlayStars.setAttribute("aria-label", `拿到 ${result.stars} 顆星`);
    ui.overlayStars.replaceChildren(...[1, 2, 3].map((star) => starIcon(star <= result.stars)));
    ui.resultNote.textContent = result.note;
    ui.newRecord.classList.toggle("hidden", !result.newBest);
    animateScore(result.score);
  }

  if (mode === "map") {
    ui.mapStarTotal.textContent = `${starTotal} / ${MAX_STARS}`;
    ui.mapPlay.textContent = state.button;
    drawMap(state);
  }
}

function goalTile({ goal, left }: GoalProgress, _index: number, goals: GoalProgress[]) {
  const tile = element("li", "goal-tile");
  tile.append(goalIcon(goal), element("strong", "", formatNumber(left)), element("span", "", goals.length > 2 ? goalName(goal) : goalTask(goal)));
  return tile;
}

function goalRow({ goal, left }: GoalProgress) {
  const row = element("li", left > 0 ? "goal-row" : "goal-row is-done");
  row.append(
    goalIcon(goal),
    element("span", "", `${goalName(goal)} ${formatNumber(goal.count - left)} / ${formatNumber(goal.count)}`),
    element("strong", "", left > 0 ? `差 ${formatNumber(left)}` : "✓ 完成")
  );
  return row;
}

function animateScore(score: number) {
  ui.resultScore.setAttribute("aria-label", `${score} 分`);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    ui.resultScore.textContent = formatNumber(score);
    return;
  }
  const start = performance.now();
  ui.resultScore.textContent = "0";
  const tick = (now: number) => {
    const progress = Math.min(1, Math.max(0, now - start) / 650);
    ui.resultScore.textContent = formatNumber(Math.round(score * (1 - (1 - progress) ** 3)));
    if (progress < 1) scoreFrame = requestAnimationFrame(tick);
  };
  scoreFrame = requestAnimationFrame(tick);
}

function closeRules() {
  ui.rulesPanel.classList.add("hidden");
  ui.rulesButton.focus();
}
