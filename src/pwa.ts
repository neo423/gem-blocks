/// <reference types="vite/client" />

/** iPadOS reports itself as a Mac, but no Mac has a touch screen. */
export function isAppleMobile(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

/** Room above the game for the status bar when it runs in a Safari tab, and where the page rests when scrolled. */
const TAB_ABOVE = 76;

/** How the game was opened: from the home screen, in a Safari tab that draws behind its bars, or anywhere else. */
export type Opened = "home" | "tab" | "other";

/** Safari 26 and later let page content show through behind the status bar and the address bar. */
export function howOpened(userAgent: string, standalone: boolean, embedded: boolean): Opened {
  if (standalone) return "home";
  const version = /Version\/(\d+)\S* .*Safari\//.exec(userAgent)?.[1];
  return !embedded && /iPhone/.test(userAgent) && Number(version) >= 26 ? "tab" : "other";
}

/**
 * Size of a page that reaches every edge of an upright iPhone, or undefined where the normal layout already does.
 * "above" and "below" are the parts behind the status bar and the address bar.
 */
export function fullPage(opened: Opened, screenHeight: number, width: number, height: number) {
  const hidden = screenHeight - height;
  if (opened === "other" || width >= height || hidden < 0) return undefined;
  if (opened === "tab") {
    // The status bar takes its share of the hidden height; the rest, and a little spare, is the address bar.
    const below = Math.max(0, hidden - (screenHeight < 740 ? 20 : 44));
    return { above: TAB_ABOVE, below, height: TAB_ABOVE + height + below };
  }
  // From the home screen the page can be laid out one status bar short (WebKit 301108), so trust the screen instead.
  return hidden <= 100 ? { above: 0, below: 0, height: screenHeight } : undefined;
}

/**
 * Lets the game reach the edges of an iPhone screen. iOS cuts position: fixed off at its bars and leaves a plain strip
 * there; only page content taller than the window shows behind them. So the game becomes such a page, held in place.
 */
export function fillScreen(): void {
  const { standalone } = navigator as Navigator & { standalone?: boolean };
  const opened = howOpened(navigator.userAgent, standalone === true, window.self !== window.top);
  if (opened === "other") return;
  const page = document.documentElement;
  let rest: number | undefined;
  const hold = () => {
    if (rest !== undefined && Math.abs(window.scrollY - rest) > 0.5) window.scrollTo({ top: rest, behavior: "instant" });
  };
  const update = () => {
    const full = fullPage(opened, screen.height, window.innerWidth, window.innerHeight);
    rest = full?.above;
    page.classList.toggle("full-page", full !== undefined);
    page.classList.toggle("in-tab", full !== undefined && opened === "tab");
    page.style.setProperty("--page-height", full ? `${full.height}px` : null);
    page.style.setProperty("--behind-bar", full ? `${full.below}px` : null);
    hold();
  };
  history.scrollRestoration = "manual";
  update();
  window.addEventListener("resize", update);
  window.addEventListener("load", hold);
  window.addEventListener("pageshow", update);
  // Tapping the status bar scrolls to the top: go back once it stops.
  let timer = 0;
  window.addEventListener("scroll", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(hold, 140);
  }, { passive: true });
}

/** Marks a panel whose card fits, so that dragging it does not move the page instead. */
export function watchFit(panel: HTMLElement, card: HTMLElement): void {
  const update = () => {
    const { paddingTop, paddingBottom } = getComputedStyle(panel);
    // offsetHeight ignores the card's entrance animation.
    const room = panel.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom);
    panel.classList.toggle("is-fitting", card.offsetHeight <= room);
  };
  const observer = new ResizeObserver(update);
  observer.observe(panel);
  observer.observe(card);
}

/** Makes the game installable and playable offline. */
export function setUpInstall(): void {
  // iPhone home-screen launches rely on the apple-* meta tags; linking a manifest there breaks the full-screen layout.
  if (!isAppleMobile(navigator.userAgent, navigator.maxTouchPoints)) {
    const link = document.createElement("link");
    link.rel = "manifest";
    link.href = "./manifest.webmanifest";
    document.head.append(link);
  }
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((error) => console.warn("離線功能無法啟用", error));
    });
  }
}
