import { SPLASH_MS, SPLASH_SEEN_KEY } from "./brand.js";

let timer = 0, tick = 0, side = 1, bound = false;
const $ = (id: string): HTMLElement | null => document.getElementById(id);

function finish(): void {
  const s = $("splash"); if (!s || s.classList.contains("out")) return;
  window.clearTimeout(timer); window.clearInterval(tick);
  s.classList.add("out");
  try { sessionStorage.setItem(SPLASH_SEEN_KEY, "1"); } catch { /* ignore */ }
  const root = $("root"); if (root) root.inert = false;
  window.setTimeout(() => { s.hidden = true; (document.querySelector("nav button") as HTMLElement | null)?.focus(); }, 650);
}

function tilt(deg: number): void { $("logo")?.style.setProperty("--a", `${deg}deg`); }
function goLive(): void { $("logo")?.classList.add("live"); }

function bind(): void {
  if (bound) return; bound = true;
  const logo = $("logo") as HTMLElement, hint = $("sp-hint") as HTMLElement;
  logo.querySelector(".beam")?.addEventListener("animationend", goLive, { once: true });
  // pointer-follow tilt (mouse/touch/pen)
  $("splash")?.addEventListener("pointermove", (e) => {
    if (!logo.classList.contains("live") || logo.classList.contains("busy")) return;
    const x = (e as PointerEvent).clientX / window.innerWidth - 0.5; // -0.5 … 0.5
    tilt(Math.max(-12, Math.min(12, x * 28)));
  });
  // click / tap / Enter / Space: weigh the scale, then show it settles balanced (منه = له)
  logo.addEventListener("click", () => {
    goLive(); logo.classList.add("busy"); logo.classList.remove("ring"); void logo.offsetWidth; logo.classList.add("ring");
    side *= -1; tilt(14 * side);
    hint.textContent = "كفّة تثقل… ⚖";
    window.setTimeout(() => { tilt(0); hint.textContent = "منه = له ✔ — الميزان دائمًا يتوازن"; logo.classList.remove("busy"); }, 900);
  });
  $("sp-skip")?.addEventListener("click", finish);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("splash")?.hidden) finish(); });
}

/** Runs the branded welcome for SPLASH_MS (default 10 s). `force` replays it even if already seen this session. */
export function startSplash(force = false): void {
  const s = $("splash"), root = $("root"); if (!s) return;
  let seen = false; try { seen = sessionStorage.getItem(SPLASH_SEEN_KEY) === "1"; } catch { /* ignore */ }
  if (seen && !force) { s.hidden = true; return; }
  bind();
  window.clearTimeout(timer); window.clearInterval(tick);
  const logo = $("logo") as HTMLElement, fill = $("sp-fill") as HTMLElement, cd = $("sp-cd") as HTMLElement;
  s.hidden = false; s.classList.remove("out"); logo.classList.remove("live", "busy"); tilt(0);
  // restart CSS animations (entry sequence + progress bar)
  s.querySelectorAll<SVGElement | HTMLElement>(".beam,.pan,.coin,.sp-h,.sp-en,.sp-w,.sp-sub,.sp-by,.sp-hint").forEach((n) => { n.style.animation = "none"; void (n as HTMLElement).getBoundingClientRect(); n.style.animation = ""; });
  fill.style.animation = "none"; void fill.offsetWidth; fill.style.setProperty("--dur", `${SPLASH_MS}ms`); fill.style.animation = "";
  logo.querySelector(".beam")?.addEventListener("animationend", goLive, { once: true });
  if (root) root.inert = true;
  const t0 = Date.now();
  const update = (): void => { cd.textContent = `يبدأ التطبيق خلال ${Math.max(0, Math.ceil((SPLASH_MS - (Date.now() - t0)) / 1000))} ثوانٍ`; };
  update(); tick = window.setInterval(update, 250);
  timer = window.setTimeout(finish, SPLASH_MS);
  (document.getElementById("sp-skip") as HTMLElement).focus({ preventScroll: true });
}
