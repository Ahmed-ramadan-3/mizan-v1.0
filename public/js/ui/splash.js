import { SPLASH_MS, SPLASH_SEEN_KEY, SPLASH_TARGET } from "./brand.js";
let timer = 0, raf = 0, side = 1, bound = false, runId = 0;
const $ = (id) => document.getElementById(id);
const HOLD_MS = 800; // progress finishes, then the completed state is shown before closing (total stays SPLASH_MS)
const STAGES = [[0, "نسجّل أول قيد"], [0.25, "نرحّل إلى دفتر الأستاذ"], [0.5, "نُرصِّد الحسابات"], [0.75, "نُعدّ ميزان المراجعة"], [1, "الميزان متوازن ✔"]];
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const fmt = (v) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function finish() {
    const s = $("splash");
    if (!s || s.classList.contains("out"))
        return;
    window.clearTimeout(timer);
    window.cancelAnimationFrame(raf);
    runId++;
    s.classList.add("out");
    try {
        sessionStorage.setItem(SPLASH_SEEN_KEY, "1");
    }
    catch { /* ignore */ }
    const root = $("root");
    if (root)
        root.inert = false;
    window.setTimeout(() => { if (s.classList.contains("out")) {
        s.hidden = true;
        document.querySelector("nav button")?.focus();
    } }, 650);
}
function coin(x, y, dx, dy) {
    const host = $("sp-coins");
    if (!host || reduced())
        return;
    const c = document.createElement("span");
    c.className = "pc";
    c.textContent = "£";
    c.style.left = `${x}px`;
    c.style.top = `${y}px`;
    c.style.setProperty("--dx", `${dx}px`);
    c.style.setProperty("--dy", `${dy}px`);
    c.addEventListener("animationend", () => c.remove());
    host.append(c);
}
function tilt(deg) { $("logo")?.style.setProperty("--a", `${deg}deg`); }
function goLive() { $("logo")?.classList.add("live"); }
function bind() {
    if (bound)
        return;
    bound = true;
    const logo = $("logo"), hint = $("sp-hint");
    $("splash")?.addEventListener("pointermove", (e) => {
        if (!logo.classList.contains("live") || logo.classList.contains("busy"))
            return;
        tilt(Math.max(-12, Math.min(12, (e.clientX / window.innerWidth - 0.5) * 28)));
    });
    logo.addEventListener("click", () => {
        goLive();
        logo.classList.add("busy");
        logo.classList.remove("ring");
        void logo.offsetWidth;
        logo.classList.add("ring");
        side *= -1;
        tilt(14 * side);
        hint.textContent = "كفّة تثقل… ⚖";
        const r = logo.getBoundingClientRect();
        for (let i = 0; i < 6; i++)
            coin(r.left + r.width / 2, r.top + r.height * 0.7, (Math.random() - 0.5) * 220, -80 - Math.random() * 120);
        window.setTimeout(() => { tilt(0); hint.textContent = "منه = له ✔ — الميزان دائمًا يتوازن"; logo.classList.remove("busy"); }, 900);
    });
    $("sp-skip")?.addEventListener("click", finish);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("splash")?.hidden)
        finish(); });
}
/** Branded welcome lasting SPLASH_MS (10 s): money counter + bar grow together, then settle "balanced". `force` replays it. */
export function startSplash(force = false) {
    const s = $("splash"), root = $("root");
    if (!s)
        return;
    let seen = false;
    try {
        seen = sessionStorage.getItem(SPLASH_SEEN_KEY) === "1";
    }
    catch { /* ignore */ }
    if (seen && !force) {
        s.hidden = true;
        return;
    }
    bind();
    window.clearTimeout(timer);
    window.cancelAnimationFrame(raf);
    const id = ++runId;
    const logo = $("logo"), knob = $("sp-knob"), amt = $("sp-amt"), pct = $("sp-pct"), stage = $("sp-stage"), track = $("sp-track"), money = s.querySelector(".sp-money");
    s.hidden = false;
    s.classList.remove("out");
    money.classList.remove("done");
    logo.classList.remove("live", "busy");
    tilt(0);
    s.querySelectorAll(".beam,.pan,.coin,.sp-h,.sp-en,.sp-w,.sp-sub,.sp-by,.sp-hint,.sp-money,.rmark,.sp-by .handle").forEach((n) => { n.style.animation = "none"; void n.getBoundingClientRect(); n.style.animation = ""; });
    logo.querySelector(".beam")?.addEventListener("animationend", goLive, { once: true });
    if (root)
        root.inert = true;
    const t0 = performance.now(), dur = SPLASH_MS - HOLD_MS;
    let lastCoin = 0, lastPct = -1, lastStage = -1, doneShown = false;
    const frame = (now) => {
        if (id !== runId)
            return;
        const t = Math.min(1, (now - t0) / dur), p = ease(t);
        track.style.setProperty("--p", p.toFixed(4));
        amt.textContent = fmt(t >= 1 ? SPLASH_TARGET : Math.floor(p * SPLASH_TARGET * 100) / 100); // floor: the final amount appears only at completion
        const pc = Math.round(p * 100);
        if (pc !== lastPct) {
            lastPct = pc;
            pct.textContent = `${pc}%`;
            track.setAttribute("aria-valuenow", String(pc));
        }
        const st = STAGES.filter(([th]) => p >= th).length - 1; // stage tracked on its own: the last stage only appears at completion
        if (st !== lastStage) {
            lastStage = st;
            stage.textContent = STAGES[st][1];
        }
        if (now - lastCoin > 320 && t < 1) {
            lastCoin = now;
            const r = knob.getBoundingClientRect();
            coin(r.left + r.width / 2, r.top, (Math.random() - 0.5) * 120, -90 - Math.random() * 90);
        }
        if (t >= 1 && !doneShown) {
            doneShown = true;
            money.classList.add("done");
            amt.textContent = fmt(SPLASH_TARGET);
            const r = amt.getBoundingClientRect();
            for (let i = 0; i < 16; i++)
                coin(r.left + r.width / 2, r.top + r.height / 2, (Math.random() - 0.5) * 380, -60 - Math.random() * 200);
        }
        if (t < 1)
            raf = window.requestAnimationFrame(frame);
    };
    raf = window.requestAnimationFrame(frame);
    timer = window.setTimeout(finish, SPLASH_MS);
    document.getElementById("sp-skip").focus({ preventScroll: true });
}
