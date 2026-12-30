// iOS keeps the layout viewport tall when the soft keyboard covers it. Fit the app
// to the visual viewport while a terminal/composer or the Editor (with its phone key row) owns focus, including raw xterm input.
let users = 0;
let detach = () => {};
// A keyboard leaves about half the screen. iOS seems to report far less at times (perhaps on coming back to the app with the
// keyboard up): fitting to that leaves only the header and tabs, so it is ignored.
const LEAST = 0.3;
// The reading can settle after the last event, so it is taken again a little later (ms).
const AGAIN = [100, 350, 1000];
export function keyboardViewport(
  height: number,
  offsetTop: number,
  fullHeight: number,
  scale: number,
  focused: boolean,
) {
  return focused && Math.abs(scale - 1) < 0.05 && fullHeight - height > 100 && height >= fullHeight * LEAST
    ? { height: Math.round(height), top: Math.round(offsetTop) }
    : null;
}
// How tall the page is without a keyboard. An iPhone can report the small height as the window's too, and then the two look
// the same: so the page's own height counts as well, and the tallest seen since the phone was last turned.
let tall = { width: 0, height: 0 };
export function fullHeight(width: number, ...heights: number[]) {
  tall = { width, height: Math.max(tall.width === width ? tall.height : 0, ...heights) };
  return tall.height;
}
export function trackTerminalViewport() {
  if (users++ === 0) {
    const vv = window.visualViewport;
    let focusFrame = 0;
    let timers: ReturnType<typeof setTimeout>[] = [];
    const rootStyle = document.documentElement.style;
    const clear = () => {
      document.body.classList.remove("term-keyboard");
      rootStyle.removeProperty("--term-viewport-height");
      rootStyle.removeProperty("--term-viewport-top");
    };
    const update = () => {
      const active = document.activeElement;
      const focused = active instanceof HTMLElement && !!active.closest(".term, .termkeys, .edpane");
      const full = fullHeight(window.innerWidth, window.innerHeight, document.documentElement.clientHeight);
      const viewport =
        vv && matchMedia("(max-width:640px)").matches
          ? keyboardViewport(vv.height, vv.offsetTop, full, vv.scale, focused)
          : null;
      if (!viewport) return clear();
      rootStyle.setProperty("--term-viewport-height", `${viewport.height}px`);
      rootStyle.setProperty("--term-viewport-top", `${viewport.top}px`);
      document.body.classList.add("term-keyboard");
    };
    const settle = () => {
      timers.forEach(clearTimeout);
      timers = AGAIN.map((ms) => setTimeout(update, ms));
    };
    const resized = () => {
      update();
      settle();
    };
    const focus = () => {
      cancelAnimationFrame(focusFrame);
      focusFrame = requestAnimationFrame(update);
      settle();
    };
    vv?.addEventListener("resize", resized);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", resized);
    window.addEventListener("pageshow", resized);
    document.addEventListener("visibilitychange", resized);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", focus);
    update();
    detach = () => {
      vv?.removeEventListener("resize", resized);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", resized);
      window.removeEventListener("pageshow", resized);
      document.removeEventListener("visibilitychange", resized);
      timers.forEach(clearTimeout);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", focus);
      cancelAnimationFrame(focusFrame);
      clear();
    };
  }
  return () => {
    if (--users === 0) detach();
  };
}
