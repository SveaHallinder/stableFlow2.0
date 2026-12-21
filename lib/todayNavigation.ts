type TodayHomeReset = (() => void) | null;

let resetTodayHomeHandler: TodayHomeReset = null;

/** Tab layout registers the navigator-backed Idag home reset (web-safe). */
export function registerTodayHomeReset(handler: TodayHomeReset) {
  resetTodayHomeHandler = handler;
}

/** Jump to Idag home, clearing nested horse/paddock screens when possible. */
export function requestTodayHome() {
  if (resetTodayHomeHandler) {
    resetTodayHomeHandler();
    return true;
  }
  return false;
}

// These destinations share the Idag stack, even when opened from another tab.
export function sourceTab(from?: string | string[]) {
  const tab = Array.isArray(from) ? from[0] : from;
  switch (tab) {
    case 'stable-horses': return '/stable-horses';
    case 'calendar': return '/calendar';
    case 'feed': return '/feed';
    case 'messages': return '/messages';
    case 'profile': return '/profile';
    default: return undefined;
  }
}
