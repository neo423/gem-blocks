export function formatNumber(value: number) {
  return value.toLocaleString("en-US");
}

export function formatTime(seconds: number) {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}
