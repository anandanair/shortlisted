/** How long after a click a second one still counts as the same double click, in ms. */
export const DOUBLE_CLICK_MS = 500;

let lastPass = -Infinity;

/**
 * True when a click on "Not for me" may hide a job. The job leaves at once and the next one slides
 * under the pointer, so more clicks within half a second are ignored, whichever job they land on.
 */
export function takePassClick(): boolean {
  const now = performance.now();
  if (now - lastPass < DOUBLE_CLICK_MS) return false;
  lastPass = now;
  return true;
}
