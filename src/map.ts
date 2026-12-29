import { LEVELS, REGIONS, sceneFor } from "./game/match3/levels";
import type { SceneKey } from "./game/match3/types";
import { element, goalIcon, starIcon } from "./goalView";

const MAP_WIDTH = 300;
const STEP = 86;
const MARGIN = 74;
/** Room for the sign at the start of every region. */
const SIGN_SPACE = 84;
const MAP_HEIGHT = MARGIN * 2 + STEP * (LEVELS.length - 1) + SIGN_SPACE * REGIONS.length;

/** Level 1 sits at the bottom and the path winds upward. */
function position(index: number) {
  return {
    x: Math.round(MAP_WIDTH / 2 + Math.sin(index * 1.15) * 104),
    y: MAP_HEIGHT - MARGIN - index * STEP - SIGN_SPACE * REGIONS.filter(({ from }) => from <= index + 1).length
  };
}

function pathData() {
  return LEVELS.map((_, index) => {
    const { x, y } = position(index);
    if (index === 0) return `M${x} ${y}`;
    const from = position(index - 1);
    const middle = (from.y + y) / 2;
    return `C${from.x} ${middle} ${x} ${middle} ${x} ${y}`;
  }).join(" ");
}

/** The name of each region, just below its first level. */
function drawSigns() {
  return REGIONS.map(({ name, from, cover, scene }) => {
    const sign = element("h3", "map-sign");
    sign.dataset.scene = scene;
    sign.style.top = `${position(from - 1).y + SIGN_SPACE - 8}px`;
    sign.append(goalIcon(cover ? { kind: cover, count: 1 } : { kind: "gem", gem: 0, count: 1 }), name);
    return sign;
  });
}

/** Shows the scenery of whichever region is in the middle of the scrolled map. */
function followRegions(scroller: HTMLElement, onScene: (scene: SceneKey) => void) {
  const signs = REGIONS.map(({ from }) => position(from - 1).y + SIGN_SPACE - 8);
  let shown = -1;
  const update = (force = false) => {
    const middle = scroller.scrollTop + scroller.clientHeight / 2;
    const region = Math.max(0, signs.filter((y) => y >= middle).length - 1);
    if (region === shown && !force) return;
    shown = region;
    onScene(REGIONS[region].scene);
  };
  scroller.addEventListener("scroll", () => update(), { passive: true });
  return update;
}

/** Builds the level map once and returns a function that redraws the player's progress on it. */
export function createMap(scroller: HTMLElement, onSelect: (level: number) => void, onScene: (scene: SceneKey) => void) {
  const showScene = followRegions(scroller, onScene);
  const track = element("ol", "map-track");
  track.style.width = `${MAP_WIDTH}px`;
  track.style.height = `${MAP_HEIGHT}px`;
  const path = `<path d="${pathData()}"/>`;
  scroller.innerHTML = `<div class="map-inner"><svg class="map-path" aria-hidden="true" width="${MAP_WIDTH}" height="${MAP_HEIGHT}">${path}${path}</svg></div>`;
  const inner = scroller.firstElementChild!;
  inner.append(...drawSigns(), track);

  const nodes = LEVELS.map((_, index) => {
    const { x, y } = position(index);
    const item = element("li", "map-stop");
    item.dataset.scene = sceneFor("adventure", index + 1);
    item.style.left = `${x}px`;
    item.style.top = `${y}px`;
    const button = element("button", "map-node");
    button.type = "button";
    button.addEventListener("click", () => onSelect(index + 1));
    const stars = element("span", "map-stars");
    item.append(button, stars);
    track.append(item);
    return { item, button, stars };
  });

  return ({ unlocked, stars }: { unlocked: number; stars: number[] }) => {
    nodes.forEach(({ item, button, stars: row }, index) => {
      const level = index + 1;
      const isLocked = level > unlocked;
      const isCurrent = level === unlocked;
      const earned = stars[index];
      item.classList.toggle("is-current", isCurrent);
      button.disabled = isLocked;
      button.replaceChildren(element("span", "map-number", String(level)));
      if (isCurrent) {
        const face = element("img");
        face.src = "/assets/faces/ruby-king.webp";
        face.alt = "";
        button.prepend(face);
      }
      button.setAttribute("aria-label", `第 ${level} 關，${isLocked ? "還沒解鎖" : `${earned} 顆星`}`);
      const showStars = !isLocked && (!isCurrent || earned > 0);
      row.replaceChildren(...(showStars ? [1, 2, 3].map((star) => starIcon(star <= earned)) : []));
    });
    scroller.scrollTop = position(unlocked - 1).y - scroller.clientHeight / 2;
    showScene(true);
  };
}
