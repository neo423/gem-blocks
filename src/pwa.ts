/// <reference types="vite/client" />

/** iPadOS reports itself as a Mac, but no Mac has a touch screen. */
export function isAppleMobile(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

/** Height an iPhone leaves uncovered below a page opened from the home screen: it can lay out one status bar short. */
export function uncoveredHeight(screenHeight: number, pageHeight: number, isPortrait: boolean): number {
  const gap = screenHeight - pageHeight;
  return isPortrait && gap > 0 && gap <= 100 ? gap : 0;
}

/** Lets the full-screen panels reach the bottom of the screen; only iPhones and iPads define navigator.standalone. */
export function fillScreen(): void {
  if (!(navigator as Navigator & { standalone?: boolean }).standalone) return;
  const page = document.documentElement;
  const update = () => {
    const gap = uncoveredHeight(screen.height, page.clientHeight, page.clientWidth < page.clientHeight);
    page.style.setProperty("--screen-gap", `${gap}px`);
  };
  update();
  window.addEventListener("resize", update);
  window.addEventListener("pageshow", update);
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
