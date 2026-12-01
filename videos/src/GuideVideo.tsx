import React from "react";
import { AbsoluteFill, Easing, Img, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { CalculateMetadataFunction } from "remotion";
import { Audio } from "@remotion/media";
import { C, gridBg, mono, sans } from "./theme";
import { Timeline, captionAt, cameraAt, clicksAt, cursorAt, cutAt, lengthMs, noteAt, pictureAt, startMs } from "./timeline";

// The words on the cards come from public/meta/<id>.json (record/meta.mjs), so they change without recording again.
export type Meta = { title: string; subtitle: string; recap: string[]; next: string };
export type GuideVideoProps = {
  readonly id: string;
  readonly number: number;
  readonly timeline?: Timeline;
  readonly meta?: Meta;
};

export const TITLE_S = 6;
export const END_S = 6.5;
const FPS = 30;

export const calculateMetadata: CalculateMetadataFunction<GuideVideoProps> = async ({ props }) => {
  const [timeline, meta]: [Timeline, Meta] = await Promise.all([
    fetch(staticFile(`raw/${props.id}/timeline.json`)).then((r) => r.json()),
    fetch(staticFile(`meta/${props.id}.json`)).then((r) => r.json()),
  ]);
  return { durationInFrames: Math.ceil((TITLE_S + lengthMs(timeline) / 1000 + END_S) * FPS), fps: FPS, props: { ...props, timeline, meta } };
};

const ease = { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.16, 1, 0.3, 1) } as const;
const inOut = { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.bezier(0.65, 0, 0.35, 1) } as const;

/** **bold** in a line becomes emphasis */
const Rich: React.FC<{ text: string; em: React.CSSProperties }> = ({ text, em }) => (
  <>{text.split("**").map((part, i) => (i % 2 ? <span key={i} style={em}>{part}</span> : <React.Fragment key={i}>{part}</React.Fragment>))}</>
);

/* ---------- title card: the words on the left, the app as a figure on the right, which then fills the screen ---------- */
const HERO = { x: 1010, y: 250, w: 790, h: 444 };
const TitleCard: React.FC<{ number: number; meta: Meta; first: string }> = ({ number, meta, first }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width, height } = useVideoConfig();
  const grow = interpolate(frame, [durationInFrames - 1.1 * fps, durationInFrames], [0, 1], inOut);
  const words = 1 - interpolate(frame, [durationInFrames - 1.2 * fps, durationInFrames - 0.5 * fps], [0, 1], inOut);
  const rise = (a: number) => ({ opacity: interpolate(frame, [a * fps, (a + 0.7) * fps], [0, 1], ease), translate: `0 ${interpolate(frame, [a * fps, (a + 0.9) * fps], [22, 0], ease)}px` });
  const x = HERO.x * (1 - grow), y = HERO.y * (1 - grow), w = HERO.w + (width - HERO.w) * grow, h = HERO.h + (height - HERO.h) * grow;
  return (
    <AbsoluteFill style={{ ...gridBg, fontFamily: sans, color: C.ink }}>
      <div style={{ position: "absolute", left: 130, top: 250, width: 800, opacity: words }}>
        <div style={{ ...rise(0.1), fontFamily: mono, fontSize: 28, fontWeight: 500, color: C.accent, letterSpacing: "0.06em" }}>VIDEO {String(number).padStart(2, "0")}</div>
        <div style={{ ...rise(0.25), fontSize: 100, fontWeight: 600, letterSpacing: "-0.025em", lineHeight: 1.02, marginTop: 22, textWrap: "balance" }}>{meta.title}</div>
        <div style={{ ...rise(0.55), width: 120, height: 5, background: C.ink, marginTop: 40 }} />
        <div style={{ ...rise(0.7), fontSize: 38, color: C.muted, marginTop: 36, lineHeight: 1.32, textWrap: "pretty" }}>{meta.subtitle}</div>
      </div>
      <div style={{ position: "absolute", left: 130, right: 130, bottom: 96, display: "flex", justifyContent: "space-between", fontFamily: mono, fontSize: 24, color: C.muted, opacity: words * interpolate(frame, [0.9 * fps, 1.5 * fps], [0, 1], ease) }}>
        <span>BOREHOLE FIELD LOG · USER GUIDE</span>
        <span>Fictional example data</span>
      </div>
      <div style={{ position: "absolute", left: x, top: y, width: w, height: h, overflow: "hidden", outline: `${3 * (1 - grow)}px solid ${C.ink}`, boxShadow: `0 ${24 * (1 - grow)}px ${60 * (1 - grow)}px rgba(28,35,41,${0.28 * (1 - grow)})`, opacity: interpolate(frame, [0.4 * fps, 1.1 * fps], [0, 1], ease), scale: String(interpolate(frame, [0.4 * fps, 1.4 * fps], [0.96, 1], ease)) }}>
        <Img src={staticFile(first)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </div>
    </AbsoluteFill>
  );
};

/* ---------- the recording, with camera, cursor, clicks, explainer cards and captions ---------- */
const Cursor: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <svg width={34} height={46} viewBox="0 0 17 23" style={{ position: "absolute", left: x - 3, top: y - 2, filter: "drop-shadow(0 3px 4px rgba(0,0,0,.35))" }}>
    <path d="M1 1v17.5l4.6-4.2 3.1 7.2 3.2-1.4-3.1-7h6.4z" fill={C.ink} stroke="#fff" strokeWidth={1.4} strokeLinejoin="round" />
  </svg>
);

const Screen: React.FC<{ tl: Timeline }> = ({ tl }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const ms = (frame / fps) * 1000;
  const k = width / tl.w; // window CSS px -> video px
  const cam = cameraAt(tl, ms);
  const cur = cursorAt(tl, ms);
  const cap = captionAt(tl, ms);
  const { note, k: split } = noteAt(tl, ms);
  const cut = cutAt(tl, ms);
  const sx = (x: number) => (x - cam.cx) * cam.s * k + width / 2;
  const sy = (y: number) => (y - cam.cy) * cam.s * k + height / 2;
  // with an explainer card the picture slides right and shrinks (still 16:9) and the card takes the left column
  const COL = 600, sc = 1 - (COL / width) * split, ox = COL * split, oy = (height - height * sc) / 2;
  const len = lengthMs(tl), caps = tl.events.filter((e) => e.kind === "caption").map((e) => (e.t - startMs(tl)) / len);
  const done = Math.min(1, frame / durationInFrames);
  return (
    <AbsoluteFill style={{ ...gridBg }}>
      {note ? (
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: COL, padding: "130px 60px 0 70px", boxSizing: "border-box", fontFamily: sans, color: C.ink, opacity: Math.max(0, (split - 0.75) / 0.25), translate: `${(split - 1) * 70}px 0` }}>
          <div style={{ fontFamily: mono, fontSize: 22, letterSpacing: "0.08em", color: C.accent }}>HOW IT WORKS</div>
          <div style={{ fontSize: 54, fontWeight: 600, lineHeight: 1.06, letterSpacing: "-0.02em", marginTop: 18, textWrap: "balance" }}>{note.title}</div>
          <div style={{ width: 90, height: 5, background: C.ink, marginTop: 28 }} />
          {note.body ? <div style={{ fontSize: 32, lineHeight: 1.42, marginTop: 28, textWrap: "pretty" }}>{note.body}</div> : null}
          {note.foot ? <div style={{ fontFamily: mono, fontSize: 21, lineHeight: 1.5, marginTop: 30, color: C.muted }}>{note.foot}</div> : null}
        </div>
      ) : null}
      <div style={{ position: "absolute", left: ox, top: oy, width, height, transformOrigin: "0 0", scale: String(sc), overflow: "hidden", backgroundColor: C.ink, boxShadow: split > 0 ? `0 24px 60px rgba(28,35,41,${0.3 * split})` : undefined }}>
        <AbsoluteFill style={{ transformOrigin: "0 0", translate: `${sx(0)}px ${sy(0)}px`, scale: String(cam.s) }}>
          <Img src={staticFile(`raw/${tl.id}/${pictureAt(tl, ms)}`)} style={{ width, height }} />
        </AbsoluteFill>
        {clicksAt(tl, ms).map((c, i) => (
          <div key={i} style={{ position: "absolute", left: sx(c.x), top: sy(c.y), width: 0, height: 0 }}>
            <div style={{ position: "absolute", left: -40 * c.k - 12, top: -40 * c.k - 12, width: 80 * c.k + 24, height: 80 * c.k + 24, borderRadius: "50%", border: `5px solid ${C.water}`, opacity: 1 - c.k }} />
          </div>
        ))}
        <Cursor x={sx(cur.x)} y={sy(cur.y)} />
        {cut ? (
          <div style={{ position: "absolute", right: 48, top: 48, background: C.ink, color: C.paper, fontFamily: mono, fontSize: 30, padding: "14px 22px", opacity: interpolate(cut.since, [0, 200, 1500, 1800], [0, 1, 1, 0]) }}>
            {cut.label}
          </div>
        ) : null}
      </div>
      {cap ? (
        <div style={{ position: "absolute", left: ox + 60, right: 60, bottom: 62, display: "flex", justifyContent: "center" }}>
          <div style={{ maxWidth: 1480 - ox, background: "rgba(28,35,41,.94)", color: C.paper, padding: "22px 36px 24px", fontFamily: sans, fontSize: 41, fontWeight: 500, lineHeight: 1.28, letterSpacing: "-0.005em", textAlign: "center", textWrap: "balance", boxShadow: "0 12px 34px rgba(28,35,41,.32)", opacity: interpolate(cap.since, [0, 260], [0, 1], ease), translate: `0 ${interpolate(cap.since, [0, 380], [16, 0], ease)}px` }}>
            <Rich text={cap.text} em={{ color: "#a9d3f0", fontWeight: 600 }} />
          </div>
        </div>
      ) : null}
      {/* how far through: a thin rule along the bottom, a tick for each step */}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 8, background: "rgba(28,35,41,.18)" }}>
        <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${done * 100}%`, background: C.accent }} />
        {caps.map((p, i) => <div key={i} style={{ position: "absolute", left: `${p * 100}%`, top: 0, bottom: 0, width: 3, background: "rgba(247,246,241,.9)" }} />)}
      </div>
    </AbsoluteFill>
  );
};

/* ---------- sound: the spoken captions, a soft click for each click ---------- */
const Sound: React.FC<{ tl: Timeline }> = ({ tl }) => {
  const { fps } = useVideoConfig();
  const at = (t: number) => Math.max(0, Math.round(((t - startMs(tl)) / 1000) * fps));
  return (
    <>
      {tl.events.map((e, i) =>
        e.kind === "caption" && e.voice ? (
          <Sequence key={i} name={`Voice: ${e.text.slice(0, 32)}`} from={at(e.t)} layout="none">
            <Audio src={staticFile(e.voice)} />
          </Sequence>
        ) : e.kind === "click" ? (
          <Sequence key={i} name="Click" from={at(e.t)} durationInFrames={Math.round(0.5 * fps)} layout="none">
            <Audio src={staticFile("sfx/mouse-click.wav")} volume={0.35} />
          </Sequence>
        ) : null,
      )}
    </>
  );
};

/* ---------- end card: what to remember, and what's next ---------- */
const EndCard: React.FC<{ meta: Meta }> = ({ meta }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rise = (a: number) => ({ opacity: interpolate(frame, [a * fps, (a + 0.6) * fps], [0, 1], ease), translate: `0 ${interpolate(frame, [a * fps, (a + 0.8) * fps], [20, 0], ease)}px` });
  return (
    <AbsoluteFill style={{ ...gridBg, fontFamily: sans, color: C.ink, opacity: interpolate(frame, [0, 0.4 * fps], [0, 1], ease) }}>
      <div style={{ position: "absolute", left: 130, top: 190, width: 1060 }}>
        <div style={{ ...rise(0.1), fontFamily: mono, fontSize: 26, color: C.accent, letterSpacing: "0.06em" }}>REMEMBER</div>
        <div style={{ ...rise(0.2), fontSize: 76, fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.05, marginTop: 18 }}>{meta.title}</div>
        <div style={{ marginTop: 52 }}>
          {meta.recap.map((r, i) => (
            <div key={i} style={{ ...rise(0.6 + i * 0.35), display: "flex", gap: 28, alignItems: "baseline", borderTop: `1.5px solid ${C.ink}`, padding: "22px 0 24px" }}>
              <span style={{ fontFamily: mono, fontSize: 30, color: C.accent, width: 50 }}>{String(i + 1).padStart(2, "0")}</span>
              <span style={{ fontSize: 40, lineHeight: 1.3 }}>{r}</span>
            </div>
          ))}
        </div>
      </div>
      {meta.next ? (
        <div style={{ ...rise(1.9), position: "absolute", right: 130, top: 300, width: 470, background: C.ink, color: C.paper, padding: "34px 38px 38px" }}>
          <div style={{ fontFamily: mono, fontSize: 24, letterSpacing: "0.06em", color: "#a9d3f0" }}>NEXT VIDEO →</div>
          <div style={{ fontSize: 48, fontWeight: 600, lineHeight: 1.1, marginTop: 16, letterSpacing: "-0.015em" }}>{meta.next}</div>
        </div>
      ) : null}
      <div style={{ ...rise(1.4), position: "absolute", left: 130, right: 130, bottom: 96, fontFamily: mono, fontSize: 24, color: C.muted }}>
        Every step is written out in the user guide on the download page.
      </div>
    </AbsoluteFill>
  );
};

export const GuideVideo: React.FC<GuideVideoProps> = ({ number, timeline, meta }) => {
  const { fps, durationInFrames } = useVideoConfig();
  if (!timeline || !meta) return null;
  const title = Math.round(TITLE_S * fps), rec = durationInFrames - title - Math.round(END_S * fps);
  return (
    <AbsoluteFill style={{ backgroundColor: C.paper }}>
      <Sequence name="Title" durationInFrames={title}>
        <TitleCard number={number} meta={meta} first={`raw/${timeline.id}/${pictureAt(timeline, 0)}`} />
        {timeline.titleVoice ? (
          <Sequence name="Title voice" from={Math.round(0.5 * fps)} layout="none">
            <Audio src={staticFile(timeline.titleVoice)} />
          </Sequence>
        ) : null}
      </Sequence>
      <Sequence name="Recording" from={title} durationInFrames={rec}>
        <Screen tl={timeline} />
        <Sound tl={timeline} />
      </Sequence>
      <Sequence name="Page turn" from={title + rec - Math.round(0.1 * fps)} durationInFrames={Math.round(1.2 * fps)} layout="none">
        <Audio src={staticFile("sfx/page-turn.wav")} volume={0.4} />
      </Sequence>
      <Sequence name="End" from={title + rec} durationInFrames={Math.round(END_S * fps)}>
        <EndCard meta={meta} />
      </Sequence>
    </AbsoluteFill>
  );
};
