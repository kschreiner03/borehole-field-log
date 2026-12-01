// Reads public/raw/<id>/timeline.json, written by record/record.mjs, and answers "what is on screen at time t".
// Times are milliseconds from the start of the recording; positions are in the app window's CSS pixels.
export type Ev =
  | { t: number; kind: "start" | "end" }
  | { t: number; kind: "caption"; text: string; voice?: string; ms?: number }
  | { t: number; kind: "move"; x: number; y: number; ms: number; from: { x: number; y: number } }
  | { t: number; kind: "click"; x: number; y: number }
  | { t: number; kind: "focus"; rect: [number, number, number, number] | null }
  | { t: number; kind: "key"; key: string }
  | { t: number; kind: "note"; title: string | null; body?: string; foot?: string }
  | { t: number; kind: "cut"; label: string };

export type Timeline = {
  id: string;
  title: string;
  subtitle: string;
  titleVoice?: string;
  fps: number;
  w: number;
  h: number;
  startFrame: number;
  frames: string[];
  events: Ev[];
};

export const startMs = (tl: Timeline) => tl.events.find((e) => e.kind === "start")!.t;
export const lengthMs = (tl: Timeline) => tl.events.find((e) => e.kind === "end")!.t - startMs(tl);

/** the recorded picture showing at ms after the start */
export const pictureAt = (tl: Timeline, ms: number) => {
  const i = Math.min(tl.frames.length - 1, Math.max(0, Math.round(((startMs(tl) + ms) / 1000) * tl.fps)));
  return tl.frames[i] ?? tl.frames[tl.frames.length - 1];
};

const easeOut = (k: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);

/** the cursor, following the recorded moves (the same easing the recorder used) */
export const cursorAt = (tl: Timeline, ms: number) => {
  const t = startMs(tl) + ms;
  let pos = { x: tl.w / 2, y: tl.h / 2 };
  for (const e of tl.events) {
    if (e.kind !== "move" || e.t > t) continue;
    const k = easeOut((t - e.t) / e.ms);
    pos = { x: e.from.x + (e.x - e.from.x) * k, y: e.from.y + (e.y - e.from.y) * k };
  }
  return pos;
};

/** clicks still rippling at ms: how far through each ripple is (0..1) */
export const clicksAt = (tl: Timeline, ms: number, dur = 500) => {
  const t = startMs(tl) + ms;
  return tl.events.flatMap((e) => (e.kind === "click" && t >= e.t && t < e.t + dur ? [{ x: e.x, y: e.y, k: (t - e.t) / dur }] : []));
};

/** the caption showing at ms, and how long it has been showing */
export const captionAt = (tl: Timeline, ms: number) => {
  const t = startMs(tl) + ms;
  let cur: { text: string; since: number } | null = null;
  for (const e of tl.events) if (e.kind === "caption" && e.t <= t) cur = { text: e.text, since: t - e.t };
  return cur;
};

/** the camera: scale and the window point at the centre of the screen, easing between focus targets */
export const cameraAt = (tl: Timeline, ms: number, ease = 700) => {
  const t = startMs(tl) + ms;
  const whole = { s: 1, cx: tl.w / 2, cy: tl.h / 2 };
  const target = (r: [number, number, number, number] | null) => {
    if (!r) return whole;
    const s = Math.min(1.55, Math.max(1, Math.min(tl.w / r[2], tl.h / r[3]) * 0.9));
    const half = { x: tl.w / 2 / s, y: tl.h / 2 / s };
    return { s, cx: Math.min(tl.w - half.x, Math.max(half.x, r[0] + r[2] / 2)), cy: Math.min(tl.h - half.y, Math.max(half.y, r[1] + r[3] / 2)) };
  };
  let from = whole, to = whole, at = -Infinity;
  for (const e of tl.events) {
    if (e.kind !== "focus" || e.t > t) continue;
    const k = easeOut((e.t - at) / ease);
    from = { s: from.s + (to.s - from.s) * k, cx: from.cx + (to.cx - from.cx) * k, cy: from.cy + (to.cy - from.cy) * k };
    to = target(e.rect);
    at = e.t;
  }
  const k = easeOut((t - at) / ease);
  return { s: from.s + (to.s - from.s) * k, cx: from.cx + (to.cx - from.cx) * k, cy: from.cy + (to.cy - from.cy) * k };
};

/** the explainer card showing at ms (title null = none), and how far the slide to the split layout has gone (0..1) */
export const noteAt = (tl: Timeline, ms: number, ease = 650) => {
  const t = startMs(tl) + ms;
  type Note = { title: string; body: string; foot: string; since: number };
  let cur: Note | null = null, last: Note | null = null, openAt = -Infinity, closeAt = -Infinity;
  for (const e of tl.events) {
    if (e.kind !== "note" || e.t > t) continue;
    if (e.title) { if (!cur) openAt = e.t; cur = { title: e.title, body: e.body || "", foot: e.foot || "", since: t - e.t }; }
    else if (cur) { closeAt = e.t; last = cur; cur = null; }
  }
  const k = cur ? easeOut((t - openAt) / ease) : 1 - easeOut((t - closeAt) / ease);
  return { note: cur ?? (k > 0 ? last : null), k: Math.max(0, Math.min(1, k)) };
};

/** a label for a stretch of waiting cut out of the recording, shown for a moment after the cut */
export const cutAt = (tl: Timeline, ms: number, show = 1800) => {
  const t = startMs(tl) + ms;
  const e = [...tl.events].reverse().find((x) => x.kind === "cut" && x.t <= t && t - x.t < show) as { t: number; label: string } | undefined;
  return e ? { label: e.label, since: t - e.t } : null;
};
