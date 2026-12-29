import { memo } from "react";

/* ===== ClayAudio — Web Audio tulen ikut template, tiada fail audio ===== */
class ClayAudioEngine {
  sfxOn = true;
  bgmOn = false;
  private bgmPaused = false;
  private lifecycleBound = false;
  private ctx: AudioContext | null = null;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  handledAt = 0;
  private readonly bgmMelody = [523.25,0,659.25,587.33,523.25,0,440.0,493.88,523.25,0,659.25,783.99,659.25,0,587.33,0];
  constructor() {
    this.bindLifecycle();
  }
  private isHidden(): boolean {
    try {
      return typeof document !== "undefined" && (document.hidden || document.visibilityState === "hidden");
    } catch {
      return false;
    }
  }
  private bindLifecycle() {
    if (this.lifecycleBound || typeof window === "undefined" || typeof document === "undefined") return;
    this.lifecycleBound = true;
    const onVisibility = () => {
      if (this.isHidden()) this.pauseForBackground();
      else this.resumeFromBackground();
    };
    const onPause = () => this.pauseForBackground();
    const onResume = () => this.resumeFromBackground();
    try {
      document.addEventListener("visibilitychange", onVisibility);
      document.addEventListener("freeze", onPause as EventListener);
      document.addEventListener("resume", onResume as EventListener);
      window.addEventListener("pagehide", onPause);
      window.addEventListener("pageshow", onResume);
      window.addEventListener("beforeunload", onPause);
    } catch { /* senyap */ }
  }
  private stopBgmTimer() {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
  private startBgmTimer() {
    this.stopBgmTimer();
    if (!this.bgmOn || this.bgmPaused || this.isHidden()) return;
    const tick = () => {
      if (!this.bgmOn || this.bgmPaused || this.isHidden()) {
        this.stopBgmTimer();
        return;
      }
      this.bgmNote(this.bgmMelody[this.bgmStep % this.bgmMelody.length]);
      this.bgmStep++;
    };
    tick();
    this.bgmTimer = window.setInterval(tick, Math.round(60000 / 76 / 2));
  }
  pauseForBackground() {
    this.bgmPaused = true;
    this.stopBgmTimer();
    try {
      if (this.ctx && this.ctx.state === "running") {
        this.ctx.suspend().catch(() => {});
      }
    } catch {}
  }
  resumeFromBackground() {
    if (this.isHidden()) return;
    this.bgmPaused = false;
    if (!this.bgmOn) return;
    this.ensureContext();
    this.startBgmTimer();
  }
  markHandled() { this.handledAt = Date.now(); }
  private ensureContext() {
    this.bindLifecycle();
    if (this.isHidden()) return;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
      }
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    } catch { /* audio tidak sesekali sekat permainan */ }
  }
  unlock() {
    this.ensureContext();
    if (this.bgmOn && !this.bgmPaused && !this.isHidden() && this.bgmTimer === null) {
      this.startBgmTimer();
    }
  }
  private ready(): AudioContext | null {
    if (!this.sfxOn || this.isHidden()) return null;
    this.unlock();
    return this.ctx;
  }
  playBubblePop() {
    const ctx = this.ready(); if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(340, t);
      osc.frequency.exponentialRampToValueAtTime(680, t + 0.065);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.11, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.09);
    } catch {}
  }
  playWoodblock() {
    const ctx = this.ready(); if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(720, t);
      osc.frequency.exponentialRampToValueAtTime(360, t + 0.045);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.10, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.065);
    } catch {}
  }
  playPaperFlip() {
    const ctx = this.ready(); if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * 0.12);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buffer;
      const filter = ctx.createBiquadFilter(); filter.type = "bandpass";
      filter.frequency.setValueAtTime(750, t);
      filter.frequency.exponentialRampToValueAtTime(1900, t + 0.1);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.055, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(t); src.stop(t + 0.12);
    } catch {}
  }
  playCoinPlink() {
    const ctx = this.ready(); if (!ctx) return;
    try {
      const t = ctx.currentTime;
      [987.77, 1318.51].forEach((freq, i) => {
        const start = t + i * 0.06;
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = "triangle"; osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.08, start + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
        osc.connect(gain).connect(ctx.destination);
        osc.start(start); osc.stop(start + 0.3);
      });
    } catch {}
  }
  playRhodesAge(milestone = false) {
    const ctx = this.ready(); if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass"; filter.frequency.setValueAtTime(1400, t);
      filter.connect(ctx.destination);
      [261.63, 329.63, 392.0, 493.88].forEach((freq, i) => {
        const start = t + i * 0.04;
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = "sine"; osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.065, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.52);
        osc.connect(gain).connect(filter);
        osc.start(start); osc.stop(start + 0.55);
      });
      if (milestone) {
        [1174.66, 1567.98, 1975.53].forEach((freq, i) => {
          const start = t + 0.18 + i * 0.065;
          const osc = ctx.createOscillator(), gain = ctx.createGain();
          osc.type = "triangle"; osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.001, start);
          gain.gain.exponentialRampToValueAtTime(0.045, start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.9);
          osc.connect(gain).connect(filter);
          osc.start(start); osc.stop(start + 0.92);
        });
      }
    } catch {}
  }
  private bgmNote(freq: number) {
    if (!this.bgmOn || this.bgmPaused || this.isHidden() || !this.ctx || !freq || this.ctx.state !== "running") return;
    try {
      const ctx = this.ctx, t = ctx.currentTime;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass"; filter.frequency.setValueAtTime(1400, t);
      filter.connect(ctx.destination);
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = "sine"; osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.028, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
      osc.connect(gain).connect(filter);
      osc.start(t); osc.stop(t + 0.46);
    } catch {}
  }
  setBgm(on: boolean) {
    this.bgmOn = on;
    this.bgmPaused = false;
    this.stopBgmTimer();
    if (!on) return;
    this.ensureContext();
    this.startBgmTimer();
  }
}
export const ClayAudio = new ClayAudioEngine();

export function SoundPills({ sfxOn, bgmOn, onToggleSfx, onToggleBgm, compact = false }:
  { sfxOn: boolean; bgmOn: boolean; onToggleSfx: () => void; onToggleBgm: () => void; compact?: boolean }) {
  const base = `clay-btn font-clay shrink-0 rounded-full font-bold ${compact ? "px-2.5 py-1.5 text-[11px]" : "px-5 py-3 text-[14px]"}`;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <button type="button" data-sound="none" onClick={onToggleSfx} aria-pressed={sfxOn}
        className={base} style={sfxOn
          ? { background: "linear-gradient(180deg,#98C6AD,#86B69C)", color: "#fff", border: "2px solid #B5DAC5", borderBottom: "4px solid #5E9276" }
          : { background: "#fff", color: "#4A3F35", border: "2px solid #fff", borderBottom: "4px solid #DFD5C3" }}>
        SFX: {sfxOn ? "ON" : "OFF"}
      </button>
      <button type="button" data-sound="none" onClick={onToggleBgm} aria-pressed={bgmOn}
        className={base} style={bgmOn
          ? { background: "linear-gradient(180deg,#FBE27E,#F6D55C)", color: "#4A3F35", border: "2px solid #FEF0B2", borderBottom: "4px solid #D4B02C" }
          : { background: "#fff", color: "#4A3F35", border: "2px solid #fff", borderBottom: "4px solid #DFD5C3" }}>
        BGM: {bgmOn ? "ON" : "OFF"}
      </button>
    </span>
  );
}

/* Logo tipografi sahaja ikut template */
export function ClayLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`font-clay inline-flex items-start font-bold leading-none tracking-tight ${className}`}
      style={{ letterSpacing: "-0.04em" }}
      aria-label="HidupKuMY">
      <span style={{ color: "#4A3F35",
        textShadow: "0 2px 0 rgba(229,218,198,.8)" }}>Hidu</span>
      <span className="relative inline-block" style={{
        color: "#F4978E",
        textShadow: "0 2px 0 rgba(217,119,108,.45)",
      }}>p
        <svg aria-hidden viewBox="0 0 24 16" className="absolute left-1/2"
          style={{ width: "0.62em", height: "0.42em", top: "-0.34em", transform: "translateX(-50%) rotate(-6deg)" }}>
          <path d="M12 15 C12 10 12 7 12 4" stroke="#5E9276" strokeWidth="2.4" fill="none" strokeLinecap="round"/>
          <path d="M12 8 C7 8 3.5 5.5 3 1.5 C7.5 1.8 11 4 12 8Z" fill="#2E9E6B"/>
          <path d="M12 7 C16.5 7 20 4.8 20.8 1 C16.8 1.2 13.2 3.2 12 7Z" fill="#43B581"/>
        </svg>
      </span>
      <span style={{ color: "#86B69C", WebkitTextStroke: "1px #5E9276", textShadow: "0 2px 0 rgba(94,146,118,.45)" }}>Ku</span>
      <span className="ml-[0.1em] inline-block rounded-[0.32em] px-[0.18em] py-[0.08em] text-[0.4em] font-bold leading-none text-white"
        style={{
          background: "linear-gradient(180deg,#F9B1AA,#F4978E)",
          border: "2px solid #F6D55C",
          boxShadow: "0 3px 0 #D4B02C",
          transform: "rotate(6deg) translateY(0.55em)",
        }}>MY</span>
    </span>
  );
}

/* Avatar villager chibi asal (inspirasi gaya sahaja): kepala besar
   bulat lebar, telinga kecil separa bulat, badan kecil membulat,
   lengan stubby, muka mata oval + hidung kecil + blush. Rambut
   chunky dan pakaian berubah ikut peringkat umur, jantina dan
   benih nama yang sama seperti sebelum ini. */
export const ClayAvatar = memo(function ClayAvatar({ age, gender, seed = "", full = false, className = "" }:
  { age: number; gender?: string; seed?: string; full?: boolean; className?: string }) {
  let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const skins = [["#FFE3C2", "#F2C49B"], ["#F7CFA5", "#E0A878"], ["#E8B088", "#C98A5E"], ["#D69A6B", "#B57A4E"]];
  const [skinHi, skinLo] = skins[h % skins.length];
  const female = gender === "Perempuan";
  const stage = age <= 3 ? "bayi" : age <= 6 ? "tadika" : age <= 12 ? "sekolah"
    : age <= 17 ? "remaja" : age <= 40 ? "dewasa" : age <= 59 ? "pertengahan" : "emas";
  const hair = stage === "emas"
    ? ["#D8D2C8", "#CFC8BE", "#E6E1D8"][(h >> 3) % 3]
    : ["#2E211B", "#3B2A20", "#4A3428", "#5C4033", "#241C18"][(h >> 3) % 5];
  const browColor = stage === "emas" ? "#9A9186" : hair;
  /* Lelaki: 0 fringe scallop, 1 side part, 2 tuft lembut.
     Perempuan: 0 bob, 1 rambut panjang, 2 ponytail/bun. */
  const hairStyle = (h >> 7) % 3;
  const pattern = (h >> 11) % 3;
  const maleTops = ["#9DB89A", "#A8C3E0", "#F2E3C6", "#8FB8B2", "#D9B36C"];
  const femaleTops = ["#F49B8A", "#A9C29B", "#F6D98B", "#A8C3E0", "#C9B6DD"];
  const top = stage === "bayi"
    ? (female ? ["#F6C6B8", "#F6D98B", "#BFE0D2"] : ["#BFE0D2", "#F6D98B", "#BCD6F2"])[(h >> 5) % 3]
    : stage === "tadika"
      ? (female ? ["#F49B8A", "#F6D55C", "#7FC8BC"] : ["#5FB4AD", "#F6C453", "#7FB2E5"])[(h >> 5) % 3]
      : stage === "sekolah" ? "#FFFFFF"
      : stage === "emas" ? ["#B7A6C9", "#9DB89A", "#A8C3E0", "#D9B8A3"][(h >> 5) % 4]
      : (female ? femaleTops : maleTops)[(h >> 5) % 5];
  const bottomColor = stage === "sekolah"
    ? (female ? "#2F4A67" : "#3E5C50")
    : ["#6B7A5E", "#5B6B82", "#8A6F55", "#4E5D6B"][(h >> 9) % 4];
  const shoeColor = stage === "sekolah" ? "#FFFFFF"
    : ["#8A5A44", "#4A3F35", "#B5524A", "#3E6B8A"][(h >> 13) % 4];
  const tieColor = (h >> 15) % 2 ? "#8E3B46" : "#2F4A67";
  const skirt = female && (stage === "sekolah"
    || ((stage === "dewasa" || stage === "pertengahan") && (h >> 15) % 2 === 0));
  const hoodie = stage === "remaja" && (h >> 11) % 2 === 0;
  const glasses = (age >= 18 && (h >> 17) % 3 === 0)
    || (stage === "emas" && (h >> 17) % 2 === 0);
  /* Kepala lebar membulat; badan makin tinggi ikut umur */
  const headRx = stage === "bayi" ? 36 : stage === "tadika" ? 34
    : stage === "sekolah" ? 32 : stage === "remaja" ? 30 : stage === "emas" ? 28 : 29;
  const headRy = stage === "bayi" ? 31 : stage === "tadika" ? 30
    : stage === "sekolah" ? 28 : stage === "remaja" ? 27 : stage === "emas" ? 25 : 26;
  const headCy = stage === "bayi" ? 41 : 42;
  const xL = 60 - headRx, xR = 60 + headRx, topY = headCy - headRy;
  const fringeY = headCy - headRy * 0.48;
  const eyeDx = headRx * 0.38, eyeY = headCy + 3;
  const eyeRx = stage === "bayi" ? 3.8 : stage === "emas" ? 3.1 : 3.4;
  const eyeRy = stage === "bayi" ? 5.6 : stage === "emas" ? 4.6 : 5.2;
  const blushOpacity = stage === "emas" ? 0.3 : female ? 0.6 : 0.42;
  const torsoW = stage === "bayi" ? 44 : stage === "tadika" ? 46
    : stage === "sekolah" ? 48 : stage === "remaja" ? 50 : 52;
  const torsoX = 60 - torsoW / 2;
  const torsoY = stage === "bayi" ? 68 : stage === "tadika" ? 67
    : stage === "sekolah" ? 66 : stage === "remaja" ? 65 : 64;
  const torsoH = stage === "bayi" ? 34 : stage === "tadika" ? 36
    : stage === "sekolah" ? 40 : stage === "remaja" ? 44 : 46;
  const torsoBottom = torsoY + torsoH;
  const dy = full ? (stage === "bayi" ? 14 : stage === "tadika" ? 8 : stage === "sekolah" ? 4 : 0) : 0;
  const uid = `${h % 9973}-${age}-${female ? "p" : "l"}-${full ? "f" : "c"}`;
  const scallopPath = (fy: number) =>
    `M${xL} ${fy} Q${xL} ${topY - 4} 60 ${topY - 4} Q${xR} ${topY - 4} ${xR} ${fy}`
    + ` q${-headRx / 4} 9 ${-headRx / 2} 0 q${-headRx / 4} 9 ${-headRx / 2} 0`
    + ` q${-headRx / 4} 9 ${-headRx / 2} 0 q${-headRx / 4} 9 ${-headRx / 2} 0 Z`;
  const hairClip = female && age >= 4 && age <= 17 && (h >> 19) % 2 === 0 && (
    <g>
      <circle cx={xR - 9} cy={fringeY + 3} r="4" fill="#F4978E" />
      <circle cx={xR - 4} cy={fringeY + 6} r="3.2" fill="#F6D55C" />
    </g>
  );
  const backHair = female && age >= 4 ? (
    hairStyle === 0 ? (
      <path d={`M${xL - 3} ${headCy - 8} Q${xL - 5} ${headCy + headRy + 8} ${xL + 10} ${headCy + headRy + 11}`
        + ` L${xR - 10} ${headCy + headRy + 11} Q${xR + 5} ${headCy + headRy + 8} ${xR + 3} ${headCy - 8}`
        + ` Q${xR} ${topY - 5} 60 ${topY - 5} Q${xL} ${topY - 5} ${xL - 3} ${headCy - 8} Z`}
        fill={`url(#hr${uid})`} />
    ) : hairStyle === 1 ? (
      <path d={`M${xL - 4} ${headCy - 8} Q${xL - 6} ${torsoY + 30} ${xL + 6} ${torsoY + 38}`
        + ` Q60 ${torsoY + 46} ${xR - 6} ${torsoY + 38} Q${xR + 6} ${torsoY + 30} ${xR + 4} ${headCy - 8}`
        + ` Q${xR} ${topY - 5} 60 ${topY - 5} Q${xL} ${topY - 5} ${xL - 4} ${headCy - 8} Z`}
        fill={`url(#hr${uid})`} />
    ) : (
      <g fill={`url(#hr${uid})`}>
        {(h >> 21) % 2 === 0 ? (<>
          <ellipse cx={xR + 5} cy={headCy + 6} rx="9" ry="24"
            transform={`rotate(-16 ${xR + 5} ${headCy + 6})`} />
          <circle cx={xR - 2} cy={headCy - 14} r="4.5" fill="#F4978E" />
        </>) : (<>
          <circle cx={60 + headRx * 0.52} cy={topY - 1} r="10.5" />
          <circle cx={60 + headRx * 0.52} cy={topY + 6} r="4" fill="#F4978E" />
        </>)}
        <ellipse cx={xL + 1} cy={headCy + 9} rx="5" ry="14" />
        <ellipse cx={xR - 1} cy={headCy + 9} rx="5" ry="14" />
      </g>
    )
  ) : null;
  const hairFront = stage === "bayi" ? (
    <g fill="none" stroke={hair} strokeLinecap="round">
      <path d={`M60 ${topY + 2} q1 -9 9 -8 q8 1 6 8 q-2 6 -8 4`} strokeWidth="3.6" />
      <path d={`M${60 - headRx * 0.42} ${topY + 7} Q60 ${topY - 1} ${60 + headRx * 0.42} ${topY + 7}`}
        strokeWidth="3" opacity="0.55" />
    </g>
  ) : !female && stage === "emas" ? (
    <g>
      <ellipse cx={xL + 4} cy={headCy - 5} rx="6" ry="13" fill={`url(#hr${uid})`} />
      <ellipse cx={xR - 4} cy={headCy - 5} rx="6" ry="13" fill={`url(#hr${uid})`} />
      <path d={`M${xL + 7} ${headCy - 15} Q60 ${topY - 3} ${xR - 7} ${headCy - 15}`}
        fill="none" stroke={hair} strokeWidth="5" strokeLinecap="round" />
    </g>
  ) : female ? (
    <g>
      <path d={scallopPath(fringeY)} fill={`url(#hr${uid})`} />
      {hairClip}
    </g>
  ) : hairStyle === 1 ? (
    <g>
      <path d={`M${xL} ${fringeY + 9} Q${xL} ${topY - 4} 60 ${topY - 4} Q${xR} ${topY - 4} ${xR} ${fringeY + 11}`
        + ` Q${60 + headRx * 0.35} ${fringeY - 5} ${60 - headRx * 0.08} ${fringeY + 3}`
        + ` Q${xL + headRx * 0.28} ${fringeY + 8} ${xL} ${fringeY + 9} Z`}
        fill={`url(#hr${uid})`} />
      <path d={`M${60 - headRx * 0.08} ${fringeY + 2} Q${60 + headRx * 0.3} ${fringeY - 6} ${xR - 6} ${fringeY + 4}`}
        fill="none" stroke="#FFFFFF" strokeWidth="2.4" opacity="0.16" strokeLinecap="round" />
      {age >= 7 && (<>
        <rect x={xL + 1} y={fringeY + 7} width="4" height="9" rx="2" fill={hair} />
        <rect x={xR - 5} y={fringeY + 7} width="4" height="9" rx="2" fill={hair} />
      </>)}
    </g>
  ) : hairStyle === 2 ? (
    <g fill={`url(#hr${uid})`}>
      <ellipse cx={60 - headRx * 0.45} cy={topY - 1} rx="8.5" ry="12"
        transform={`rotate(-20 ${60 - headRx * 0.45} ${topY - 1})`} />
      <ellipse cx="60" cy={topY - 4} rx="9" ry="13" />
      <ellipse cx={60 + headRx * 0.45} cy={topY - 1} rx="8.5" ry="12"
        transform={`rotate(20 ${60 + headRx * 0.45} ${topY - 1})`} />
      <path d={scallopPath(fringeY - 3)} />
      {age >= 7 && (<>
        <rect x={xL + 1} y={fringeY + 4} width="4" height="9" rx="2" fill={hair} />
        <rect x={xR - 5} y={fringeY + 4} width="4" height="9" rx="2" fill={hair} />
      </>)}
    </g>
  ) : (
    <g>
      <path d={scallopPath(fringeY)} fill={`url(#hr${uid})`} />
      {age >= 7 && (<>
        <rect x={xL + 1} y={fringeY + 5} width="4" height="9" rx="2" fill={hair} />
        <rect x={xR - 5} y={fringeY + 5} width="4" height="9" rx="2" fill={hair} />
      </>)}
    </g>
  );
  const pocket = (
    <rect x={torsoX + torsoW - 19} y={torsoY + 25} width="11" height="10" rx="3"
      fill="#FFFFFF" opacity="0.38" stroke="rgba(74,63,53,.28)" strokeWidth="1.4" />
  );
  const clothingDetails = stage === "sekolah" ? (
    <g>
      <path d={`M${torsoX + 9} ${torsoY + 3} L${torsoX + torsoW - 11} ${torsoBottom - 7}`}
        stroke="#D9A441" strokeWidth="6" strokeLinecap="round" opacity="0.9" />
      <path d={`M47 ${torsoY} L60 ${torsoY + 12} L73 ${torsoY} L66 ${torsoY - 2} L60 ${torsoY + 5} L54 ${torsoY - 2} Z`}
        fill="#E8EEF2" stroke="rgba(74,63,53,.18)" strokeWidth="1.2" />
      <path d={`M56.5 ${torsoY + 6} h7 l-1.6 7 h-3.8 Z`} fill={tieColor} />
      <path d={`M57.4 ${torsoY + 13} h5.2 l-1.2 15 h-2.8 Z`} fill={tieColor} />
      {pocket}
    </g>
  ) : stage === "bayi" ? (
    <g>
      <path d={`M50 ${torsoY + 1} Q60 ${torsoY + 9} 70 ${torsoY + 1}`}
        fill="none" stroke="#FFFFFF" strokeWidth="3.4" opacity="0.75" strokeLinecap="round" />
      <circle cx="60" cy={torsoY + 16} r="2.2" fill="#FFFFFF" opacity="0.9" />
      <circle cx="60" cy={torsoY + 24} r="2.2" fill="#FFFFFF" opacity="0.9" />
      <circle cx={torsoX + 14} cy={torsoY + 20} r="5" fill="#FFFFFF" opacity="0.45" />
    </g>
  ) : stage === "tadika" ? (
    <g>
      <path d={`M51 ${torsoY + 1} Q60 ${torsoY + 8} 69 ${torsoY + 1}`}
        fill="none" stroke="#FFFFFF" strokeWidth="3.4" opacity="0.8" strokeLinecap="round" />
      <circle cx="60" cy={torsoY + 21} r="8" fill="#FFFFFF" opacity="0.55" />
      <circle cx="60" cy={torsoY + 21} r="4.2" fill="#F4978E" opacity="0.85" />
    </g>
  ) : stage === "emas" ? (
    <g>
      <path d={`M47 ${torsoY} h26 L60 ${torsoBottom} Z`} fill="#F7EFE0" />
      <path d={`M47 ${torsoY} L60 ${torsoBottom} M73 ${torsoY} L60 ${torsoBottom}`}
        stroke="rgba(74,63,53,.25)" strokeWidth="2" fill="none" />
      <circle cx="52" cy={torsoY + 14} r="2" fill="#8A6A4F" />
      <circle cx="68" cy={torsoY + 14} r="2" fill="#8A6A4F" />
      <circle cx="55" cy={torsoY + 27} r="2" fill="#8A6A4F" />
      <circle cx="65" cy={torsoY + 27} r="2" fill="#8A6A4F" />
    </g>
  ) : hoodie ? (
    <g>
      <path d={`M47 ${torsoY + 2} Q60 ${torsoY - 7} 73 ${torsoY + 2} Q60 ${torsoY + 10} 47 ${torsoY + 2} Z`}
        fill="rgba(74,63,53,.16)" />
      <path d={`M55 ${torsoY + 8} v9 M65 ${torsoY + 8} v9`} stroke="#FFFFFF"
        strokeWidth="2.6" strokeLinecap="round" opacity="0.9" />
      <path d={`M48 ${torsoBottom - 16} h24 l-4 13 h-16 Z`}
        fill="#FFFFFF" opacity="0.28" stroke="rgba(74,63,53,.22)" strokeWidth="1.4" />
    </g>
  ) : stage === "dewasa" || stage === "pertengahan" ? (
    <g>
      {female ? (
        <path d={`M50 ${torsoY + 1} Q60 ${torsoY + 10} 70 ${torsoY + 1}`}
          fill="none" stroke="#FFFFFF" strokeWidth="3.2" opacity="0.7" strokeLinecap="round" />
      ) : (
        <path d={`M48 ${torsoY} L60 ${torsoY + 11} L72 ${torsoY} L65 ${torsoY - 2} L60 ${torsoY + 4} L55 ${torsoY - 2} Z`}
          fill="#FFFDF8" stroke="rgba(74,63,53,.16)" strokeWidth="1.2" />
      )}
      <circle cx="60" cy={torsoY + 17} r="1.9" fill="rgba(74,63,53,.45)" />
      <circle cx="60" cy={torsoY + 25} r="1.9" fill="rgba(74,63,53,.45)" />
      <circle cx="60" cy={torsoY + 33} r="1.9" fill="rgba(74,63,53,.45)" />
      {pattern === 1 && pocket}
    </g>
  ) : (
    <g>
      <path d={`M51 ${torsoY + 1} Q60 ${torsoY + 8} 69 ${torsoY + 1}`}
        fill="none" stroke="#FFFFFF" strokeWidth="3.2" opacity="0.75" strokeLinecap="round" />
      {pattern === 1 && pocket}
      {pattern === 2 && <circle cx="60" cy={torsoY + 22} r="6.5" fill="#FFFFFF" opacity="0.45" />}
    </g>
  );
  return (
    <svg viewBox={full ? "0 0 120 146" : "8 0 104 104"}
      className={className} role="img" aria-hidden>
      <defs>
        <radialGradient id={`sk${uid}`} cx="38%" cy="30%" r="80%">
          <stop offset="0%" stopColor={skinHi} /><stop offset="100%" stopColor={skinLo} />
        </radialGradient>
        <radialGradient id={`hr${uid}`} cx="38%" cy="22%" r="85%">
          <stop offset="0%" stopColor={hair} stopOpacity="0.8" /><stop offset="100%" stopColor={hair} />
        </radialGradient>
        <linearGradient id={`tp${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={top} /><stop offset="100%" stopColor={top} stopOpacity="0.84" />
        </linearGradient>
        <clipPath id={`tc${uid}`}>
          <rect x={torsoX} y={torsoY} width={torsoW} height={torsoH} rx="17" />
        </clipPath>
      </defs>
      <g transform={`translate(0 ${dy})`}>
      {backHair}
      {full && (<>
        {skirt || stage === "bayi" ? (<>
          <rect x="49" y={torsoBottom + 2} width="9" height={stage === "bayi" ? 12 : 16} rx="4.5" fill={`url(#sk${uid})`} />
          <rect x="62" y={torsoBottom + 2} width="9" height={stage === "bayi" ? 12 : 16} rx="4.5" fill={`url(#sk${uid})`} />
        </>) : (<>
          <rect x="46" y={torsoBottom - 4} width="13" height="22" rx="5" fill={bottomColor} />
          <rect x="61" y={torsoBottom - 4} width="13" height="22" rx="5" fill={bottomColor} />
        </>)}
        <ellipse cx="52" cy={torsoBottom + (stage === "bayi" ? 16 : 21)} rx="10" ry="5.5"
          fill={stage === "bayi" ? "#FFFFFF" : shoeColor}
          stroke="rgba(74,63,53,.25)" strokeWidth="1.2" />
        <ellipse cx="68" cy={torsoBottom + (stage === "bayi" ? 16 : 21)} rx="10" ry="5.5"
          fill={stage === "bayi" ? "#FFFFFF" : shoeColor}
          stroke="rgba(74,63,53,.25)" strokeWidth="1.2" />
        {stage === "emas" && (h >> 21) % 2 === 0 && (
          <path d={`M92 ${torsoY + 30} q7 -4 8 3 L97 ${torsoBottom + 22}`}
            fill="none" stroke="#8A6A4F" strokeWidth="3.6" strokeLinecap="round" />
        )}
      </>)}
      {/* Leher + badan kecil membulat; portrait turut tunjuk bahu
          supaya avatar header tidak terapung */}
      <rect x="54" y={headCy + headRy - 10} width="12" height="18" rx="5" fill={skinLo} />
      <rect x={torsoX} y={torsoY} width={torsoW} height={torsoH} rx="17" fill={`url(#tp${uid})`} />
      <g clipPath={`url(#tc${uid})`}>
        <rect x={torsoX} y={torsoY} width="9" height={torsoH} fill="#FFFFFF" opacity="0.13" />
        <rect x={torsoX + torsoW - 11} y={torsoY} width="11" height={torsoH} fill="#4A3F35" opacity="0.07" />
        {pattern === 0 && !hoodie && (stage === "remaja" || stage === "dewasa" || stage === "pertengahan") && (<>
          <rect x={torsoX} y={torsoY + 17} width={torsoW} height="6" fill="#FFFFFF" opacity="0.4" />
          <rect x={torsoX} y={torsoY + 27} width={torsoW} height="6" fill="#FFFFFF" opacity="0.4" />
        </>)}
        {stage === "tadika" && (
          <rect x={torsoX} y={torsoBottom - 11} width={torsoW} height="6" fill="#FFFFFF" opacity="0.45" />
        )}
        {!skirt && stage !== "bayi" && (
          <rect x={torsoX} y={torsoBottom - 8} width={torsoW} height="8" fill={bottomColor} opacity="0.92" />
        )}
      </g>
      {clothingDetails}
      {skirt && (
        <g>
          <path d={`M${torsoX + 6} ${torsoBottom - 16} h${torsoW - 12}`
            + ` L${torsoX + torsoW + 2} ${torsoBottom + 6} Q60 ${torsoBottom + 12} ${torsoX - 2} ${torsoBottom + 6} Z`}
            fill={bottomColor} />
          <path d={`M50 ${torsoBottom - 13} L48 ${torsoBottom + 5} M60 ${torsoBottom - 13} v19 M70 ${torsoBottom - 13} L72 ${torsoBottom + 5}`}
            stroke="rgba(255,255,255,.28)" strokeWidth="2" fill="none" />
        </g>
      )}
      {/* Lengan pendek stubby di sisi torso + tangan bulat */}
      <ellipse cx={torsoX + 1} cy={torsoY + 15} rx="8.5" ry="12"
        transform={`rotate(16 ${torsoX + 1} ${torsoY + 15})`} fill={`url(#tp${uid})`} />
      <ellipse cx={torsoX + torsoW - 1} cy={torsoY + 15} rx="8.5" ry="12"
        transform={`rotate(-16 ${torsoX + torsoW - 1} ${torsoY + 15})`} fill={`url(#tp${uid})`} />
      <circle cx={torsoX - 5} cy={torsoY + torsoH * 0.66} r="6.2" fill={`url(#sk${uid})`} />
      <circle cx={torsoX + torsoW + 5} cy={torsoY + torsoH * 0.66} r="6.2" fill={`url(#sk${uid})`} />
      {/* Telinga kecil separa bulat di sisi kepala */}
      <ellipse cx={xL - 1} cy={headCy + 4} rx="6" ry="8" fill={skinLo} />
      <ellipse cx={xR + 1} cy={headCy + 4} rx="6" ry="8" fill={skinLo} />
      <ellipse cx={xL - 2} cy={headCy + 4} rx="2.6" ry="4.4" fill={skinHi} opacity="0.65" />
      <ellipse cx={xR + 2} cy={headCy + 4} rx="2.6" ry="4.4" fill={skinHi} opacity="0.65" />
      {/* Kepala besar bulat lebar, rahang lembut */}
      <ellipse cx="60" cy={headCy} rx={headRx} ry={headRy} fill={`url(#sk${uid})`} />
      <ellipse cx="60" cy={headCy + headRy - 4} rx={headRx * 0.62} ry="7"
        fill={skinLo} opacity="0.28" />
      {/* Blush pink oval di kedua-dua pipi */}
      <ellipse cx={60 - headRx * 0.62} cy={headCy + 11} rx="6.2" ry="3.6"
        fill="#F4978E" opacity={blushOpacity} />
      <ellipse cx={60 + headRx * 0.62} cy={headCy + 11} rx="6.2" ry="3.6"
        fill="#F4978E" opacity={blushOpacity} />
      {/* Mata oval menegak coklat gelap + highlight putih kecil */}
      <ellipse cx={60 - eyeDx} cy={eyeY} rx={eyeRx} ry={eyeRy} fill="#33261D" />
      <ellipse cx={60 + eyeDx} cy={eyeY} rx={eyeRx} ry={eyeRy} fill="#33261D" />
      <circle cx={61.2 - eyeDx} cy={eyeY - 1.8} r="1.3" fill="#fff" />
      <circle cx={61.2 + eyeDx} cy={eyeY - 1.8} r="1.3" fill="#fff" />
      {female && age >= 4 && (
        <path d={`M${60 - eyeDx - eyeRx} ${eyeY - 3.4} q-3 -1.6 -4 -4`
          + ` M${60 + eyeDx + eyeRx} ${eyeY - 3.4} q3 -1.6 4 -4`}
          stroke="#33261D" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      )}
      {/* Kening lengkung kecil */}
      <path d={`M${54.5 - eyeDx} ${eyeY - 8} Q${60 - eyeDx} ${eyeY - 10.6} ${65.5 - eyeDx} ${eyeY - 8}`
        + ` M${54.5 + eyeDx} ${eyeY - 8} Q${60 + eyeDx} ${eyeY - 10.6} ${65.5 + eyeDx} ${eyeY - 8}`}
        stroke={browColor} strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {/* Hidung sangat kecil di tengah muka + senyum kecil */}
      <ellipse cx="60" cy={headCy + 9.5} rx="2.4" ry="1.8" fill="#C98A5E" opacity="0.85" />
      <path d={`M${stage === "bayi" ? 56 : 55.5} ${headCy + 15} Q60 ${headCy + 19.4} ${stage === "bayi" ? 64 : 64.5} ${headCy + 15}`}
        stroke="#A85B4A" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      {stage === "emas" && (
        <g stroke={skinLo} strokeWidth="1.5" fill="none" strokeLinecap="round" opacity="0.75">
          <path d={`M${60 - headRx * 0.34} ${headCy - 13} Q60 ${headCy - 15.5} ${60 + headRx * 0.34} ${headCy - 13}`} />
          <path d={`M${60 - eyeDx - 4} ${eyeY + 7.5} Q${60 - eyeDx} ${eyeY + 9.5} ${60 - eyeDx + 4} ${eyeY + 7.5}`} />
          <path d={`M${60 + eyeDx - 4} ${eyeY + 7.5} Q${60 + eyeDx} ${eyeY + 9.5} ${60 + eyeDx + 4} ${eyeY + 7.5}`} />
          <path d={`M51 ${headCy + 13} q-2.4 4 .6 7.4 M69 ${headCy + 13} q2.4 4 -.6 7.4`} />
        </g>
      )}
      {hairFront}
      {stage !== "bayi" && (
        <path d={`M${xL + headRx * 0.28} ${topY + 5} Q${60 - headRx * 0.28} ${topY - 1} ${60 + headRx * 0.12} ${topY + 2}`}
          fill="none" stroke="#FFFFFF" strokeWidth="4" opacity="0.15" strokeLinecap="round" />
      )}
      {glasses && (
        <g fill="none" stroke="#6B4A35" strokeWidth="2.2">
          <rect x={60 - eyeDx - 8} y={eyeY - 7.5} width="16" height="15" rx="6" />
          <rect x={60 + eyeDx - 8} y={eyeY - 7.5} width="16" height="15" rx="6" />
          <path d={`M${60 - eyeDx + 8} ${eyeY - 2} Q60 ${eyeY - 4.6} ${60 + eyeDx - 8} ${eyeY - 2}`} />
          <path d={`M${60 - eyeDx - 8} ${eyeY - 3} L${xL + 2} ${eyeY - 5} M${60 + eyeDx + 8} ${eyeY - 3} L${xR - 2} ${eyeY - 5}`} />
        </g>
      )}
      </g>
    </svg>
  );
});

export const SegmentedBar = memo(function SegmentedBar({ value, color }: { value: number; color: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="h-[15px] min-w-0 overflow-hidden rounded-full"
      style={{ background: "#F1EBE0", border: "2px solid #fff", boxShadow: "inset 0 2px 4px rgba(108,92,74,.18)" }}>
      <div className="h-full rounded-full" style={{
        width: v + "%",
        background: `repeating-linear-gradient(90deg, ${color} 0 9px, #F1EBE0 9px 12px)`,
        transition: "width .35s cubic-bezier(.34,1.56,.64,1)",
      }} />
    </div>
  );
});

export function ClayToast({ toast }: { toast: { icon: string; text: string } | null }) {
  if (!toast) return null;
  return (
    <div role="status" className="clay-toast pointer-events-none fixed left-1/2 top-[max(0.75rem,var(--safe-area-inset-top))] z-[120] flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2.5"
      style={{ background: "#4A3F35", color: "#FAF6F0", boxShadow: "0 10px 22px -6px rgba(74,63,53,.45)" }}>
      <span aria-hidden>{toast.icon}</span>
      <span className="font-clay text-[11.5px] font-bold [overflow-wrap:anywhere]">{toast.text}</span>
    </div>
  );
}
