/// <reference types="vite/client" />

/** iPadOS reports itself as a Mac, but no Mac has a touch screen. */
export function isAppleMobile(userAgent: string, maxTouchPoints: number): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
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
