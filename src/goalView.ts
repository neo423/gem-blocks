import type { LevelGoal } from "./game/match3/levels";
import type { CoverKind } from "./game/match3/types";

/** The gem shown under each kind of cover. */
const COVERED_GEMS: Record<CoverKind, number> = { ice: 3, chain: 0, crate: 1, vine: 4 };

export function starIcon(isOn: boolean): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("star");
  svg.classList.toggle("is-on", isOn);
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", "#star-shape");
  svg.append(use);
  return svg;
}

/** A picture of what the goal asks for: a gem, a covered gem or a star for points. */
export function goalIcon(goal: LevelGoal): Element {
  if (goal.kind === "score") return starIcon(true);
  const gem = element("span", goal.kind === "gem" ? "gem" : `gem gem-${goal.kind}`);
  const art = document.createElement("i");
  art.dataset.gem = String(goal.kind === "gem" ? goal.gem : COVERED_GEMS[goal.kind]);
  gem.append(art);
  return gem;
}

export function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, className = "", text = ""): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
