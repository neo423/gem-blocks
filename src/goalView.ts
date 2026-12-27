import type { LevelGoal } from "./game/match3/levels";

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

/** A picture of what the goal asks for: a gem, an ice block or a star for points. */
export function goalIcon(goal: LevelGoal): Element {
  if (goal.kind === "score") return starIcon(true);
  const gem = element("span", goal.kind === "ice" ? "gem gem-ice" : "gem");
  const art = document.createElement("i");
  art.dataset.gem = String(goal.kind === "ice" ? 3 : goal.gem);
  gem.append(art);
  return gem;
}

export function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, className = "", text = ""): HTMLElementTagNameMap[Tag] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
