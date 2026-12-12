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
