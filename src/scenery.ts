import type { SceneKey } from "./game/match3/types";

/** Size of the portrait picture the layers were painted in, and of the wide plates around it. */
const PICTURE_WIDTH = 941;
const PLATE_WIDTH = 3001;
const PICTURE_HEIGHT = 1672;
/** Half the width of the board and its frame, which the scenery at the sides must not hide behind. */
const BOARD_REACH = 270;
/** Sharper than this is not visible in soft scenery, and costs memory on phones. */
const MAX_DENSITY = 1.5;

/** "plate" fills the screen; "sides" is split in half and pinned to the left and right edge. */
type Fit = "plate" | "sides" | "sides-top";
type Motion = "drift" | "sway" | "swing" | "glow";

interface Plane {
  /** How far the plane moves, in pixels each way. Nearer planes move more. */
  depth: number;
  motion?: Motion;
  /** Layers that move together are merged into one canvas. */
  layers: [src: string, fit: Fit][];
}

const SCENES: Record<SceneKey, Plane[]> = {
  garden: [
    { depth: 0, layers: [["/assets/scenes/garden-sky.webp", "plate"]] },
    { depth: 3, motion: "drift", layers: [["/assets/scenes/garden-clouds.webp", "plate"]] },
    { depth: 5, layers: [["/assets/scenes/garden-far.webp", "plate"]] },
    { depth: 11, layers: [["/assets/scenes/garden-ground.webp", "plate"], ["/assets/scenes/garden-castle.webp", "sides"]] },
    { depth: 0, motion: "glow", layers: [["/assets/scenes/garden-rays.webp", "plate"]] },
    { depth: 26, motion: "sway", layers: [["/assets/scenes/garden-front.webp", "sides"]] }
  ],
  cave: [
    { depth: 2, layers: [["/assets/scenes/cave-sky.webp", "plate"]] },
    { depth: 6, layers: [["/assets/scenes/cave-far.webp", "plate"]] },
    { depth: 0, motion: "glow", layers: [["/assets/scenes/cave-rays.webp", "plate"]] },
    { depth: 12, layers: [["/assets/scenes/cave-ground.webp", "plate"], ["/assets/scenes/cave-crystals.webp", "sides"]] },
    { depth: 15, motion: "swing", layers: [["/assets/scenes/cave-chains.webp", "sides-top"]] },
    { depth: 26, layers: [["/assets/scenes/cave-front.webp", "sides"]] }
  ],
  desert: [
    { depth: 0, layers: [["/assets/scenes/desert-sky.webp", "plate"]] },
    { depth: 3, motion: "drift", layers: [["/assets/scenes/desert-clouds.webp", "plate"]] },
    { depth: 5, layers: [["/assets/scenes/desert-far.webp", "plate"], ["/assets/scenes/desert-towersfar.webp", "sides"]] },
    { depth: 11, layers: [["/assets/scenes/desert-towers.webp", "sides"], ["/assets/scenes/desert-ground.webp", "plate"], ["/assets/scenes/desert-props.webp", "sides"]] },
    { depth: 0, motion: "glow", layers: [["/assets/scenes/desert-rays.webp", "plate"]] },
    { depth: 16, motion: "sway", layers: [["/assets/scenes/desert-palms.webp", "sides"]] },
    { depth: 28, motion: "sway", layers: [["/assets/scenes/desert-front.webp", "sides"]] }
  ],
  forest: [
    { depth: 0, layers: [["/assets/scenes/forest-sky.webp", "plate"]] },
    { depth: 5, layers: [["/assets/scenes/forest-far.webp", "plate"]] },
    { depth: 3, motion: "drift", layers: [["/assets/scenes/forest-clouds.webp", "plate"]] },
    { depth: 0, motion: "glow", layers: [["/assets/scenes/forest-rays.webp", "plate"]] },
    { depth: 11, layers: [["/assets/scenes/forest-ground.webp", "plate"], ["/assets/scenes/forest-giants.webp", "sides"]] },
    { depth: 16, motion: "swing", layers: [["/assets/scenes/forest-canopy.webp", "sides-top"]] },
    { depth: 27, motion: "sway", layers: [["/assets/scenes/forest-front.webp", "sides"]] }
  ]
};

/** How large the picture is drawn: it fills the height, and the sides grow into the room next to the board. */
export function sceneryScale(width: number, height: number) {
  const plate = Math.max(height / PICTURE_HEIGHT, width / PLATE_WIDTH);
  const room = (width / 2 - BOARD_REACH) / ((PICTURE_WIDTH / 2) * plate);
  return { plate, sides: plate * Math.min(1.4, Math.max(1, room * 0.75)) };
}

const pictures = new Map<string, Promise<HTMLImageElement>>();

function load(src: string) {
  let picture = pictures.get(src);
  if (!picture) {
    const image = new Image();
    image.src = src;
    picture = image.decode().then(() => image);
    picture.catch(() => pictures.delete(src));
    pictures.set(src, picture);
  }
  return picture;
}

function createCanvas(width: number, height: number, density: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const context = canvas.getContext("2d")!;
  context.scale(density, density);
  context.imageSmoothingQuality = "high";
  return { canvas, context };
}

/** Draws one half of a picture; side 0 is the left half and side 1 the right half. */
function drawHalf(context: CanvasRenderingContext2D, image: HTMLImageElement, side: number, x: number, y: number, scale: number) {
  const half = image.naturalWidth / 2;
  context.drawImage(image, half * side, 0, half, image.naturalHeight, x, y, (PICTURE_WIDTH / 2) * scale, PICTURE_HEIGHT * scale);
}

function buildPlane({ depth, motion, layers }: Plane, images: HTMLImageElement[], width: number, height: number, density: number) {
  const plane = document.createElement("div");
  plane.className = "scenery-plane";
  plane.style.setProperty("--depth", `${depth}px`);
  const mover = document.createElement("div");
  mover.className = "scenery-mover";
  plane.append(mover);

  // The spare edge hides behind the screen's edge while the plane moves. Drifting layers need more of it.
  const edge = motion === "drift" ? 48 : depth * 2 + 2;
  const fullWidth = width + edge * 2;
  const fullHeight = height + edge * 2;
  const scale = sceneryScale(fullWidth, fullHeight);
  const halfWidth = (PICTURE_WIDTH / 2) * scale.sides;
  const sidesTop = (fit: Fit) => (fit === "sides-top" ? 0 : fullHeight - PICTURE_HEIGHT * scale.sides);
  mover.style.inset = `${-edge}px`;

  if (motion === "sway" || motion === "swing") {
    // Each half bends around its own foot or hook.
    [0, 1].forEach((side) => {
      const { canvas, context } = createCanvas(halfWidth, fullHeight, density);
      layers.forEach(([, fit], index) => drawHalf(context, images[index], side, 0, sidesTop(fit), scale.sides));
      canvas.className = `scenery-${motion}`;
      canvas.style[side ? "right" : "left"] = "0";
      mover.append(canvas);
    });
    return plane;
  }

  // Light has no detail to lose.
  const { canvas, context } = createCanvas(fullWidth, fullHeight, motion === "glow" ? 0.5 : density);
  layers.forEach(([, fit], index) => {
    if (fit === "plate") {
      const plateWidth = PLATE_WIDTH * scale.plate;
      context.drawImage(images[index], (fullWidth - plateWidth) / 2, fullHeight - PICTURE_HEIGHT * scale.plate, plateWidth, PICTURE_HEIGHT * scale.plate);
      return;
    }
    drawHalf(context, images[index], 0, 0, sidesTop(fit), scale.sides);
    drawHalf(context, images[index], 1, fullWidth - halfWidth, sidesTop(fit), scale.sides);
  });
  if (motion) canvas.className = `scenery-${motion}`;
  mover.append(canvas);
  return plane;
}

/** Shows a region's layered scenery inside the host and returns the function that switches regions. */
export function createScenery(host: HTMLElement) {
  let shown: SceneKey | undefined;
  let request = 0;

  const build = async (scene: SceneKey) => {
    const current = ++request;
    const planes = SCENES[scene];
    const images = await Promise.all(planes.map(({ layers }) => Promise.all(layers.map(([src]) => load(src)))));
    if (current !== request || !host.clientWidth) return;
    const density = Math.min(MAX_DENSITY, window.devicePixelRatio || 1);
    const view = document.createElement("div");
    view.className = "scenery-view";
    view.append(...planes.map((plane, index) => buildPlane(plane, images[index], host.clientWidth, host.clientHeight, density)));
    const previous = [...host.children];
    host.append(view);
    window.setTimeout(() => previous.forEach((old) => old.remove()), 600);
  };
  // Without its layers the blurred poster of the region stays visible.
  const refresh = () => shown && build(shown).catch(() => undefined);

  let resizeTimer = 0;
  new ResizeObserver(() => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(refresh, 160);
  }).observe(host);

  // A mouse looks around the scene; phones only get the slow drift from the style sheet.
  if (window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) {
    window.addEventListener("pointermove", ({ clientX, clientY }) => {
      host.style.setProperty("--look-x", (1 - (clientX / window.innerWidth) * 2).toFixed(3));
      host.style.setProperty("--look-y", (0.5 - clientY / window.innerHeight).toFixed(3));
    }, { passive: true });
  }

  return (scene: SceneKey) => {
    if (scene === shown) return;
    shown = scene;
    void refresh();
  };
}
