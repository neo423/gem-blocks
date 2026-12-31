import Phaser from "phaser";
import "./style.css";
import { MATCH3_GAME_CONFIG } from "./game/match3/Match3Scene";
import { formatNumber } from "./game/match3/format";
import { RUSH_BONUS_SECONDS, RUSH_SECONDS } from "./game/match3/balance";
import { HERO_KEYS, HEROES, isHeroUnlocked } from "./game/match3/heroes";
import { coverTip, goalAmount, goalName, goalsMet, goalTask, LEVELS, sceneFor } from "./game/match3/levels";
import type { ExtraMode, GameMode, GoalProgress, HeroKey, OverlayState, SceneKey, UiAction, UiState } from "./game/match3/types";
import { element, goalIcon, starIcon } from "./goalView";
import { createMap } from "./map";
import { createScenery } from "./scenery";
import { fillScreen, setUpInstall, watchFit } from "./pwa";

const ui = {
  app: document.querySelector<HTMLElement>("#app")!,
  motes: document.querySelector<HTMLElement>("#motes")!,
  heading: document.querySelector<HTMLElement>("#ui-heading")!,
  score: document.querySelector<HTMLElement>("#ui-score")!,
  moves: document.querySelector<HTMLSpanElement>("#ui-moves")!,
  movesLabel: document.querySelector<HTMLElement>("#moves-label")!,
  movesWell: document.querySelector<HTMLElement>("#moves-well")!,
  goals: document.querySelector<HTMLUListElement>("#ui-goals")!,
  progress: document.querySelector<HTMLDivElement>("#ui-progress")!,
  progressTrack: document.querySelector<HTMLElement>(".progress-track")!,
  progressStars: document.querySelector<HTMLElement>("#ui-stars")!,
  homeStars: document.querySelector<HTMLElement>("#home-stars")!,
  starTotal: document.querySelector<HTMLElement>("#ui-star-total")!,
  board: document.querySelector<HTMLElement>("#game-wrap")!,
  buddy: document.querySelector<HTMLButtonElement>("#buddy")!,
  buddyFace: document.querySelector<HTMLImageElement>("#buddy-face")!,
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
  heroPanel: document.querySelector<HTMLElement>("#hero-panel")!,
  heroPicker: document.querySelector<HTMLElement>("#hero-picker")!,
  heroAbout: document.querySelector<HTMLElement>("#hero-about")!,
  overlayTip: document.querySelector<HTMLElement>("#overlay-tip")!,
  result: document.querySelector<HTMLElement>("#overlay-result")!,
  resultLabel: document.querySelector<HTMLElement>("#result-label")!,
  resultScore: document.querySelector<HTMLElement>("#result-score")!,
  resultNote: document.querySelector<HTMLElement>("#result-note")!,
  newRecord: document.querySelector<HTMLElement>("#new-record")!,
  overlayButton: document.querySelector<HTMLButtonElement>("#overlay-button")!,
  modeTiles: [...document.querySelectorAll<HTMLButtonElement>(".mode-tile")],
  homeButton: document.querySelector<HTMLButtonElement>("#home-button")!,
  replayButton: document.querySelector<HTMLButtonElement>("#replay-button")!,
  mapButton: document.querySelector<HTMLButtonElement>("#map-button")!,
  mapPlay: document.querySelector<HTMLButtonElement>("#map-play")!,
  mapScroll: document.querySelector<HTMLElement>("#map-scroll")!,
  mapStarTotal: document.querySelector<HTMLElement>("#map-star-total")!,
  homeHelp: document.querySelector<HTMLButtonElement>("#home-help")!,
  rulesButton: document.querySelector<HTMLButtonElement>("#rules-button")!,
  rulesPanel: document.querySelector<HTMLElement>("#rules-panel")!,
  rulesClose: document.querySelector<HTMLButtonElement>("#rules-close")!
};

let overlay: OverlayState | undefined;
let shownGoals = "";
let shownMilestone = 0;
let shownHero: HeroKey | undefined;
let scoreFrame = 0;
let toastTimer = 0;
let toastPriority = 0;
let buddyNoticeUntil = 0;

const TIPS = [
  "四顆排一線，會變閃電",
  "消除寶石，幫我集氣",
  "點一下引爆，也算一步",
  "排成 L 或 T，會變炸彈",
  "五顆排一線，會變星鑽",
  "兩顆特殊寶石交換，威力加倍",
  "卡住了？按提示或洗牌"
];
const RUSH_TIP = `引爆特殊寶石，加 ${RUSH_BONUS_SECONDS} 秒！`;
const FREE_TIPS = TIPS.filter((tip) => !tip.includes("一步"));
const MOVES_PER_TIP = 3;
const SECONDS_PER_TIP = 12;
const POINTS_PER_TIP = 1200;
const LOW_MOVES = 5;
const LOW_SECONDS = 10;
/** The relaxed game has no goal, so its bar fills up toward the next round number instead. */
const MILESTONE = 5000;
const MAX_STARS = LEVELS.length * 3;
const faceOf = (name: HeroKey | "ruby-king") => `/assets/faces/${name}.webp`;
// Shown the moment a round ends, so fetch them while the player is still on the menu.
([...HERO_KEYS, "ruby-king"] as const).forEach((name) => { new Image().src = faceOf(name); });

// Before the game starts, so that it measures the final layout.
fillScreen();
new Phaser.Game(MATCH3_GAME_CONFIG);
setUpInstall();
watchFit(ui.overlay, ui.overlay.querySelector<HTMLElement>(".overlay-card")!);
watchFit(ui.rulesPanel, ui.rulesPanel.querySelector<HTMLElement>(".rules-card")!);
const showScenery = createScenery(document.querySelector<HTMLElement>("#scenery")!);
const drawMap = createMap(ui.mapScroll, (level) => dispatchAction("goal", level, "adventure"), setScene);
ui.motes.append(...Array.from({ length: 14 }, () => element("i")));

window.addEventListener("gem-ui", (event) => {
  updateUi((event as CustomEvent<UiState>).detail);
});

window.addEventListener("gem-overlay", (event) => {
  showOverlay((event as CustomEvent<OverlayState>).detail);
});

window.addEventListener("gem-overlay-hide", () => {
  cancelAnimationFrame(scoreFrame);
  if (overlay) setScene(sceneFor(overlay.game, overlay.level));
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

[ui.hint, ui.shuffle, ui.pause, ui.buddy].forEach(bindPressFeedback);

ui.hint.addEventListener("click", () => dispatchAction("hint"));
ui.shuffle.addEventListener("click", () => dispatchAction("shuffle"));
ui.pause.addEventListener("click", () => dispatchAction("pause"));
ui.buddy.addEventListener("click", () => dispatchAction("skill"));
ui.soundToggles.forEach((button) => button.addEventListener("click", () => dispatchAction("sound")));
ui.homeButton.addEventListener("click", () => dispatchAction("home"));
ui.mapButton.addEventListener("click", () => dispatchAction(wayBack()));
ui.modeTiles.forEach((tile) => tile.addEventListener("click", () => dispatchAction("open", undefined, tile.dataset.game as ExtraMode)));
ui.replayButton.addEventListener("click", () => dispatchAction("play"));
[ui.homeHelp, ui.rulesButton].forEach((button) => button.addEventListener("click", () => {
  ui.overlay.scrollTop = 0;
  ui.rulesPanel.classList.remove("hidden");
  ui.rulesClose.focus({ preventScroll: true });
}));
ui.rulesClose.addEventListener("click", closeRules);
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !ui.rulesPanel.classList.contains("hidden")) closeRules();
});
[ui.overlayButton, ui.mapPlay].forEach((button) => button.addEventListener("click", () => {
  if (overlay) dispatchAction(overlay.action, overlay.level, overlay.game);
}));

function dispatchAction(action: UiAction, level?: number, game?: GameMode, hero?: HeroKey) {
  window.dispatchEvent(new CustomEvent("gem-action", { detail: { action, level, game, hero } }));
}

/** Adventure levels are left for the map; the other modes start from the home screen. */
function wayBack(): UiAction {
  return overlay?.game === "adventure" ? "map" : "home";
}

/** Dresses the page in a region's background and colours. */
function setScene(scene: SceneKey) {
  document.documentElement.dataset.scene = scene;
  showScenery(scene);
}

function updateUi(state: UiState) {
  if (ui.overlay.classList.contains("hidden")) setScene(sceneFor(state.game, state.level));
  const isReady = state.state === "playing";
  const isRush = state.game === "rush";
  const hasGoals = state.goals.length > 0;
  if (ui.app.dataset.game !== state.game) {
    ui.app.dataset.game = state.game;
    buddyNoticeUntil = 0;
  }
  if (shownHero !== state.hero) {
    shownHero = state.hero;
    ui.buddyFace.src = faceOf(state.hero);
  }
  ui.buddy.style.setProperty("--charge", `${state.charge * 100}%`);
  ui.buddy.classList.toggle("is-ready", state.charge === 1);
  ui.board.classList.toggle("is-aiming", state.aiming);
  ui.heading.textContent = state.game === "adventure" ? `第 ${state.level} 關目標` : state.game === "daily" ? "每日一題"
    : isRush && state.best > 0 ? `分數，最高 ${formatNumber(state.best)}` : "分數";
  ui.movesLabel.textContent = isRush ? "剩餘秒數" : "剩餘步數";
  ui.moves.textContent = String(isRush ? state.timeLeft : state.movesLeft);
  ui.movesWell.classList.toggle("is-low", isRush ? state.timeLeft <= LOW_SECONDS : hasGoals && state.movesLeft <= LOW_MOVES);
  ui.score.textContent = formatNumber(state.score);
  updateGoals(state.goals);
  if (hasGoals) updateStars(state.score, state.starScores);
  else if (isRush) setProgress(state.timeLeft / RUSH_SECONDS, "剩餘時間", `${state.timeLeft} 秒`);
  else setProgress((state.score % MILESTONE) / MILESTONE, "分數", `${formatNumber(state.score)} 分`);
  ui.shuffleCount.textContent = String(state.shufflesLeft);
  ui.shuffleCount.classList.toggle("is-empty", state.shufflesLeft <= 0);
  ui.shuffle.setAttribute("aria-label", state.game === "relax" ? "洗牌" : `洗牌，剩 ${state.shufflesLeft} 次`);
  ui.shuffle.disabled = state.shufflesLeft <= 0 || !isReady;
  ui.hint.disabled = !isReady;
  ui.pause.disabled = !isReady;
  ui.soundLabel.textContent = state.audioEnabled ? "聲音 開" : "聲音 關";
  ui.soundToggles.forEach((button) => {
    button.classList.toggle("off", !state.audioEnabled);
    button.setAttribute("aria-pressed", String(state.audioEnabled));
  });

  if (state.timeBonus) {
    ui.movesWell.classList.remove("is-bumped");
    void ui.movesWell.offsetWidth;
    ui.movesWell.classList.add("is-bumped");
  }
  if (state.swapNotice) {
    showToast(state.swapNotice, "special", 1300);
  } else if (state.gained) {
    const chained = state.combo && state.combo > 1;
    const points = chained ? `連鎖 ×${state.combo} +${state.gained}` : `+${state.gained}`;
    showToast(state.timeBonus ? `時間 +${state.timeBonus} 秒` : points,
      chained || state.timeBonus ? "combo" : "score", chained || state.timeBonus ? 1000 : 700);
  }
  updateBuddy(state);
}

function updateGoals(goals: GoalProgress[]) {
  const names = goals.map(({ goal }) => goalName(goal)).join();
  if (names !== shownGoals) {
    shownGoals = names;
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

function setProgress(fraction: number, label: string, valueText: string) {
  const percent = Math.min(100, fraction * 100);
  ui.progress.style.width = `${percent}%`;
  ui.progressTrack.setAttribute("aria-label", label);
  ui.progressTrack.setAttribute("aria-valuenow", String(Math.round(percent)));
  ui.progressTrack.setAttribute("aria-valuetext", valueText);
}

/** The bar runs a little past the third star so the star itself stays inside the track. */
function updateStars(score: number, starScores: number[]) {
  const full = starScores[2] / 0.94;
  setProgress(score / full, "星星進度", `${formatNumber(score)} 分`);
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
  if (state.aiming) {
    buddyNoticeUntil = 0;
    setBuddyText(HEROES[state.hero].aim!, true);
    return;
  }
  if (state.specialNotice) {
    buddyNoticeUntil = now + 4000;
    setBuddyText(state.specialNotice, true);
    return;
  }
  if (state.game === "relax") {
    const milestone = Math.floor(state.score / MILESTONE);
    if (milestone > shownMilestone && state.gained) {
      buddyNoticeUntil = now + 4000;
      setBuddyText(`${formatNumber(milestone * MILESTONE)} 分，太厲害了！`, true);
    }
    shownMilestone = milestone;
  }
  if (now < buddyNoticeUntil) {
    return;
  }
  if (state.charge === 1) {
    setBuddyText(HEROES[state.hero].ready, true);
    return;
  }
  if (state.game === "relax") {
    setBuddyText(FREE_TIPS[Math.floor(state.score / POINTS_PER_TIP) % FREE_TIPS.length], false);
    return;
  }
  if (state.game === "rush") {
    const toBest = state.best - state.score;
    if (state.timeLeft <= LOW_SECONDS) setBuddyText("時間快到了！", true);
    else if (state.best > 0 && toBest < 0) setBuddyText("新紀錄！繼續衝！", true);
    else if (state.best > 0 && toBest <= 400) setBuddyText(`再 ${formatNumber(toBest + 1)} 分就有新紀錄！`, true);
    else setBuddyText(Math.floor(state.timeLeft / SECONDS_PER_TIP) % 2 ? RUSH_TIP : FREE_TIPS[0], false);
    return;
  }
  const missing = state.goals.filter(({ left }) => left > 0);
  const [last] = missing;
  if (goalsMet(state.goals.map(({ left }) => left))) {
    setBuddyText("目標達成！", true);
  } else if (missing.length === 1 && last.left < last.goal.count && last.left <= (last.goal.kind === "score" ? 300 : 5)) {
    setBuddyText(`只差 ${goalAmount(last.goal, last.left)}！`, true);
  } else if (state.movesLeft <= LOW_MOVES) {
    setBuddyText(state.movesLeft > 0 ? `剩 ${state.movesLeft} 步，加油！` : "步數用完了", true);
  } else {
    const tip = coverTip(missing.map(({ goal }) => goal));
    const tips = tip ? [tip, ...TIPS] : TIPS;
    const used = Math.floor((state.moves - state.movesLeft) / MOVES_PER_TIP);
    setBuddyText(tips[(used + (tip ? 0 : state.level - 1)) % tips.length], false);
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
  const { mode, game, goals, result } = state;
  const starTotal = state.stars.reduce((sum, stars) => sum + stars, 0);
  ui.rulesPanel.classList.add("hidden");
  ui.overlay.dataset.mode = mode;
  // The map sets its own as it scrolls.
  if (mode !== "map") setScene(mode === "menu" ? "garden" : sceneFor(game, state.level));
  ui.overlay.classList.remove("hidden");
  ui.overlay.scrollTop = 0;
  ui.homeStars.classList.toggle("hidden", starTotal === 0);
  ui.starTotal.textContent = String(starTotal);
  ui.overlayTitle.textContent = state.title;
  ui.overlayText.textContent = state.text;
  ui.overlayFace.src = faceOf(mode === "gameover" ? "penguin" : mode === "level" && game !== "rush" ? "ruby-king" : state.hero);
  ui.heroPanel.classList.toggle("hidden", mode !== "goal");
  if (mode === "goal") drawHeroes(state);
  ui.overlayButton.textContent = state.button;
  ui.overlayButton.disabled = false;
  ui.replayButton.textContent = mode !== "pause" ? "再玩一次" : game === "adventure" ? "重玩這關" : "重新開始";
  // The relaxed game never ends, so a stray tap must not throw its score away.
  ui.replayButton.classList.toggle("hidden", !(mode === "pause" ? game !== "relax" : mode === "level" && state.action !== "play"));
  ui.mapButton.textContent = game === "adventure" ? "回地圖" : "回首頁";
  ui.mapButton.classList.toggle("hidden", mode === "menu" || state.action === wayBack());
  if (state.notes) {
    ui.modeTiles.forEach((tile) => { tile.lastElementChild!.textContent = state.notes![tile.dataset.game as ExtraMode]; });
  }

  const cards = goals ? goals.map(mode === "goal" ? goalTile : goalRow) : state.best === undefined ? [] : rushTiles(state.best);
  ui.overlayGoals.classList.toggle("hidden", cards.length === 0);
  ui.overlayGoals.replaceChildren(...cards);
  ui.overlayTip.textContent = state.tip ?? "";
  ui.overlayTip.classList.toggle("hidden", !state.tip);

  const stars = result?.stars;
  ui.overlayStars.classList.toggle("hidden", !stars);
  ui.result.classList.toggle("hidden", !result);
  if (result) {
    if (stars) {
      ui.overlayStars.setAttribute("aria-label", `拿到 ${stars} 顆星`);
      ui.overlayStars.replaceChildren(...[1, 2, 3].map((star) => starIcon(star <= stars)));
    }
    ui.resultLabel.textContent = game === "adventure" ? "這關拿到" : "這次拿到";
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

/** Before a round: who helps, and what they do. Only the adventure lets the player choose. */
function drawHeroes(state: OverlayState) {
  const { hero: chosen, unlocked } = state;
  ui.heroAbout.replaceChildren(element("strong", "", HEROES[chosen].name), `：${HEROES[chosen].about}`);
  ui.heroPicker.classList.toggle("hidden", state.game !== "adventure");
  ui.heroPicker.replaceChildren(...HERO_KEYS.map((hero) => {
    const { name, minLevel } = HEROES[hero];
    const isLocked = !isHeroUnlocked(hero, unlocked);
    const button = element("button", "hero-choice");
    const face = element("img");
    button.type = "button";
    button.disabled = isLocked;
    button.setAttribute("aria-pressed", String(hero === chosen));
    face.src = faceOf(hero);
    face.alt = "";
    button.append(face, element("span", "", isLocked ? `第 ${minLevel} 關` : name));
    button.addEventListener("click", () => {
      dispatchAction("hero", undefined, undefined, hero);
      overlay = { ...state, hero };
      ui.overlayFace.src = faceOf(hero);
      drawHeroes(overlay);
      ui.heroPicker.querySelector<HTMLButtonElement>("[aria-pressed=true]")!.focus({ preventScroll: true });
    });
    return button;
  }));
}

function goalTile({ goal, left }: GoalProgress, _index: number, goals: GoalProgress[]) {
  const tile = element("li", "goal-tile");
  tile.append(goalIcon(goal), element("strong", "", formatNumber(left)), element("span", "", goals.length > 2 ? goalName(goal) : goalTask(goal)));
  return tile;
}

/** The timed game has no goals: show the score to beat and how to earn more time. */
function rushTiles(best: number) {
  const bolt = element("span", "gem gem-bolt");
  const gem = element("i");
  gem.dataset.gem = "0";
  bolt.append(gem);
  return [
    { icon: starIcon(true), value: best > 0 ? formatNumber(best) : "0", label: "最高分" },
    { icon: bolt, value: `+${RUSH_BONUS_SECONDS} 秒`, label: "引爆特殊寶石" }
  ].map(({ icon, value, label }) => {
    const tile = element("li", "goal-tile");
    tile.append(icon, element("strong", "", value), element("span", "", label));
    return tile;
  });
}

function goalRow({ goal, left }: GoalProgress) {
  // Vines can grow past the number the level started with.
  const total = Math.max(goal.count, left);
  const row = element("li", left > 0 ? "goal-row" : "goal-row is-done");
  row.append(
    goalIcon(goal),
    element("span", "", `${goalName(goal)} ${formatNumber(total - left)} / ${formatNumber(total)}`),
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
  (ui.overlay.dataset.mode === "menu" ? ui.homeHelp : ui.rulesButton).focus({ preventScroll: true });
}
