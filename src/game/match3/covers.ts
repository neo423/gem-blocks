import type { CoverKind, CoverValue } from "./types";

/** Things that lie on top of a gem. A covered gem falls as usual but cannot be swapped. */
export const COVER_NONE = 0;
export const COVER_ICE = 1;
export const COVER_CHAIN = 2;
export const COVER_CRATE = 3;
export const COVER_CRACKED_CRATE = 4;
export const COVER_VINE = 5;

type Cover = {
  /** How the cover is drawn in a level layout, and what it starts as. */
  mark: string;
  value: CoverValue;
  name: string;
  task: string;
  unit: string;
  tip: string;
  refusal: string;
};

export const COVERS: Record<CoverKind, Cover> = {
  ice: {
    mark: "#", value: COVER_ICE, name: "冰塊", task: "敲碎冰塊", unit: "塊冰",
    tip: "在冰塊旁邊消除，冰就會碎", refusal: "冰住了！在旁邊消除就會碎"
  },
  chain: {
    mark: "x", value: COVER_CHAIN, name: "鎖鏈", task: "打開鎖鏈", unit: "個鎖鏈",
    tip: "把鎖住的寶石排成一線，鎖就會開", refusal: "鎖住了！排成一線就會開"
  },
  crate: {
    mark: "B", value: COVER_CRATE, name: "木箱", task: "打破木箱", unit: "個木箱",
    tip: "在木箱旁邊消除兩次，木箱就會破", refusal: "木箱！在旁邊消除兩次"
  },
  vine: {
    mark: "v", value: COVER_VINE, name: "藤蔓", task: "清掉藤蔓", unit: "個藤蔓",
    tip: "藤蔓會變多！每步都在旁邊消除", refusal: "藤蔓！在旁邊消除就會掉"
  }
};
export const COVER_KINDS = Object.keys(COVERS) as CoverKind[];

export function coverKind(value: CoverValue): CoverKind | undefined {
  return value === COVER_CRACKED_CRATE ? "crate" : COVER_KINDS.find((kind) => COVERS[kind].value === value);
}

/** Crates hide their gem completely, so it cannot line up with anything. */
export function hidesGem(value: CoverValue | undefined) {
  return value === COVER_CRATE || value === COVER_CRACKED_CRATE;
}
