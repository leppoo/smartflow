// Loose detection — just enough to show iOS-specific copy. Modern iPadOS
// reports a Mac UA, so we broaden to "iOS-like" (touch + Mac-shaped UA)
// to catch iPads too. False positives are harmless here — the hint is
// just a reminder to keep a recent backup.
export function isIOSLike(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const nonSafariIos = /CriOS|FxiOS|Edg|OPR/.test(ua);
  if (nonSafariIos) return false;
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  // iPadOS 13+ masquerades as desktop Mac. Touch points > 1 is the tell.
  return typeof navigator.maxTouchPoints === 'number'
    && navigator.maxTouchPoints > 1
    && /Mac/.test(ua);
}
