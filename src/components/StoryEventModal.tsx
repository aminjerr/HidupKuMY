/* src/components/StoryEventModal.tsx — Dynamic Cinematic Story Event Presentation
   Renders distinct scene layouts per event theme (family, romance, career,
   financial, social, crisis, milestone) while preserving HidupKuMY's warm clay
   visual identity, full SPM slip support, choice lock safety, "Kejutkan aku",
   and the always-visible "Skip Setahun" footer. */

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Dices,
  Heart,
  Landmark,
  MapPin,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { ClayAvatar } from "../clay";
import {
  SCENE_THEMES,
  classifyStoryScene,
  describeChoiceMeta,
  extractSceneNarrative,
  formatStoryDate,
  formatStoryLocation,
  resolveEmotionalContext,
  resolveEventParticipants,
  resolveStoryContinuity,
  type OutcomeDelta,
  type SceneParticipant,
  type StorySceneTheme,
} from "../engine/storyPresentation";

type Props = {
  game: any;
  ev: any;
  isResult: boolean;
  isSpm: boolean;
  storyText: string;
  categoryLabel: string;
  titleText: string;
  spmSummary: any;
  spmCertLineText: string;
  slipNoteText: string;
  naturalText: (s: any) => string;
  formatChoiceLabel: (choice: any) => string;
  isChoiceLocked: (choice: any) => boolean;
  canSurprise: boolean;
  onChoose: (idx: number) => void;
  onDismissNoAfford: () => void;
  onSurprise: () => void;
  onSkipYear: () => void;
  formatRm: (n: number) => string;
  fallbackIcon: React.ReactNode;
  personalDebt: number;
  ptptnDebt: number;
};

function ThemeIcon({ theme, size = 14, color }: { theme: StorySceneTheme; size?: number; color?: string }) {
  const props = { size, style: color ? { color } : undefined, "aria-hidden": true as const };
  switch (theme) {
    case "family": return <Heart {...props} />;
    case "romance": return <Heart {...props} />;
    case "career": return <Briefcase {...props} />;
    case "financial": return <Wallet {...props} />;
    case "social": return <Users {...props} />;
    case "crisis": return <AlertTriangle {...props} />;
    default: return <Sparkles {...props} />;
  }
}

function PortraitBubble({
  participant,
  size = 54,
  accent,
  highlight = false,
}: {
  participant: SceneParticipant;
  size?: number;
  accent: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className="relative flex items-end justify-center overflow-hidden rounded-full bg-white"
        style={{
          width: size,
          height: size,
          border: `2.5px solid ${highlight ? accent : "#FFFFFF"}`,
          boxShadow: highlight
            ? `0 3px 0 ${accent}55, 0 6px 14px -6px rgba(74,63,53,.28)`
            : "0 3px 0 rgba(200,188,168,.8)",
        }}
      >
        <ClayAvatar
          age={participant.age}
          gender={participant.gender}
          seed={participant.seed}
          className="translate-y-1"
        />
      </div>
      <span
        className="max-w-[78px] truncate text-center text-[12px] font-bold leading-tight"
        style={{ color: "inherit" }}
        title={participant.name}
      >
        {participant.shortName}
      </span>
    </div>
  );
}

export default function StoryEventModal({
  game,
  ev,
  isResult,
  isSpm,
  storyText,
  categoryLabel,
  titleText,
  spmSummary,
  spmCertLineText,
  slipNoteText,
  naturalText,
  formatChoiceLabel,
  isChoiceLocked,
  canSurprise,
  onChoose,
  onDismissNoAfford,
  onSurprise,
  onSkipYear,
  formatRm,
  fallbackIcon,
  personalDebt,
  ptptnDebt,
}: Props) {
  const [continuityOpen, setContinuityOpen] = useState(false);

  const themeId = useMemo(() => classifyStoryScene(game, ev), [game, ev]);
  const theme = SCENE_THEMES[themeId];
  const isDarkHeader = themeId === "crisis";

  const participants = useMemo(() => resolveEventParticipants(game, ev), [game, ev]);
  const emotion = useMemo(() => resolveEmotionalContext(game, ev, themeId), [game, ev, themeId]);
  const continuity = useMemo(() => resolveStoryContinuity(game, ev), [game, ev]);
  const dateLabel = useMemo(() => formatStoryDate(game), [game]);
  const locationLabel = useMemo(() => formatStoryLocation(game), [game]);

  const narrative = useMemo(
    () => (isResult ? { intro: storyText, dialogue: null, closing: "" } : extractSceneNarrative(storyText, participants, themeId, titleText)),
    [isResult, storyText, participants, themeId, titleText],
  );

  const openChoices = useMemo(
    () => (ev?.choices || []).map((c: any, i: number) => ({ c, i })).filter(({ c }: any) => !isChoiceLocked(c)),
    [ev, isChoiceLocked],
  );

  const primaryParticipant = participants[0] || null;
  const headerTextColor = isDarkHeader ? "#FFF7F4" : "#4A3F35";
  const headerMutedColor = isDarkHeader ? "rgba(255,240,234,0.82)" : "#7B6B5A";

  const playerAsParticipant: SceneParticipant = {
    id: "player",
    name: game.name,
    shortName: game.nameShort || game.name,
    roleLabel: "Kau",
    age: game.age,
    gender: game.gender,
    seed: game.name,
    alive: !game.dead,
  };

  /* Build scene-specific visual header block */
  const renderSceneVisual = () => {
    if (isResult && isSpm) {
      return (
        <div className="mb-2 flex justify-center">
          {fallbackIcon}
        </div>
      );
    }

    if (themeId === "romance" && primaryParticipant) {
      return (
        <div className="mt-2.5 flex items-center justify-center gap-3">
          <PortraitBubble participant={playerAsParticipant} size={52} accent={theme.accent} />
          <div className="flex flex-col items-center gap-0.5 pb-4">
            <Heart size={18} style={{ color: theme.accent, fill: theme.accent }} aria-hidden />
            {typeof primaryParticipant.closeness === "number" && (
              <span className="tabular-nums text-[12px] font-bold" style={{ color: theme.accentText }}>
                {primaryParticipant.closeness}%
              </span>
            )}
          </div>
          <PortraitBubble participant={primaryParticipant} size={52} accent={theme.accent} highlight />
        </div>
      );
    }

    if (themeId === "family" && participants.length > 0) {
      return (
        <div className="mt-2.5 flex items-start justify-center gap-4">
          {participants.slice(0, 2).map((p, i) => (
            <div key={p.id} className="flex flex-col items-center">
              <PortraitBubble participant={p} size={54} accent={theme.accent} highlight={i === 0} />
              <span className="mt-0.5 text-[12px]" style={{ color: headerMutedColor }}>
                {p.roleLabel}
                {typeof p.closeness === "number" ? ` · ${p.closeness}%` : ""}
              </span>
            </div>
          ))}
        </div>
      );
    }

    if (themeId === "social" && participants.length > 0) {
      return (
        <div className="mt-2.5 flex items-center gap-3">
          <div className="flex -space-x-2">
            {participants.slice(0, 3).map((p) => (
              <div
                key={p.id}
                className="flex h-12 w-12 items-end justify-center overflow-hidden rounded-full bg-white"
                style={{
                  border: `2.5px solid ${theme.accent}`,
                  boxShadow: "0 2px 6px rgba(74,63,53,.18)",
                }}
              >
                <ClayAvatar age={p.age} gender={p.gender} seed={p.seed} className="translate-y-1" />
              </div>
            ))}
          </div>
          <div className="min-w-0 flex-1 text-left">
            <p className="truncate text-[14px] font-bold leading-snug" style={{ color: headerTextColor }}>
              {participants.map((p) => p.shortName).join(", ")}
            </p>
            <p className="text-[12px] leading-snug" style={{ color: headerMutedColor }}>
              {primaryParticipant?.roleLabel}
              {typeof primaryParticipant?.closeness === "number" ? ` · Rapat ${primaryParticipant.closeness}%` : ""}
            </p>
          </div>
        </div>
      );
    }

    if (themeId === "career") {
      return (
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {primaryParticipant ? (
              <div
                className="flex h-11 w-11 shrink-0 items-end justify-center overflow-hidden rounded-full bg-white"
                style={{ border: `2px solid ${theme.accent}` }}
              >
                <ClayAvatar age={primaryParticipant.age} gender={primaryParticipant.gender} seed={primaryParticipant.seed} className="translate-y-1" />
              </div>
            ) : (
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white"
                style={{ border: `1.5px solid ${theme.border}` }}
              >
                <Briefcase size={20} style={{ color: theme.accent }} aria-hidden />
              </div>
            )}
            <div className="min-w-0 text-left">
              <p className="truncate text-[13px] font-bold leading-tight" style={{ color: theme.accentText }}>
                {game.job ? game.job.title : game.studying ? `Pelajar ${game.studying.label}` : "Langkah Kerjaya"}
              </p>
              <p className="truncate text-[12px] leading-snug" style={{ color: headerMutedColor }}>
                {primaryParticipant
                  ? `${primaryParticipant.shortName} · ${primaryParticipant.roleLabel}`
                  : game.job
                    ? `${game.job.yearsExp} thn pengalaman`
                    : game.qualification || "Fasa awal"}
              </p>
            </div>
          </div>
          {game.job?.salary > 0 && (
            <span className="shrink-0 text-right tabular-nums text-[12px] font-bold" style={{ color: theme.accentText }}>
              {formatRm(Math.round(game.job.salary / 12))}/bln
            </span>
          )}
        </div>
      );
    }

    if (themeId === "financial") {
      return (
        <div
          className="mt-2.5 grid grid-cols-2 gap-3 border-t pt-2.5 sm:grid-cols-3"
          style={{ borderColor: `${theme.border}` }}
        >
          <div className="text-left">
            <p className="text-[12px]" style={{ color: headerMutedColor }}>Tunai semasa</p>
            <p className="tabular-nums text-[15px] font-bold leading-tight" style={{ color: "#2F5441" }}>
              {formatRm(Math.max(0, Number(game.cash) || 0))}
            </p>
          </div>
          <div className="text-left">
            <p className="text-[12px]" style={{ color: headerMutedColor }}>Hutang</p>
            <p className="tabular-nums text-[15px] font-bold leading-tight" style={{ color: personalDebt > 0 ? "#B8473D" : "#4A3F35" }}>
              {personalDebt > 0 ? formatRm(personalDebt) : "Tiada"}
            </p>
          </div>
          {ptptnDebt > 0 && game.tookPtptn && (
            <div className="col-span-2 text-left sm:col-span-1">
              <p className="text-[12px]" style={{ color: headerMutedColor }}>PTPTN</p>
              <p className="tabular-nums text-[15px] font-bold leading-tight" style={{ color: "#B8473D" }}>
                {formatRm(ptptnDebt)}
              </p>
            </div>
          )}
        </div>
      );
    }

    if (themeId === "crisis" && primaryParticipant) {
      return (
        <div className="mt-2.5 flex items-center gap-3">
          <div
            className="flex h-12 w-12 shrink-0 items-end justify-center overflow-hidden rounded-full bg-[#FFF7F4]"
            style={{ border: "2px solid rgba(255,220,210,.7)" }}
          >
            <ClayAvatar age={primaryParticipant.age} gender={primaryParticipant.gender} seed={primaryParticipant.seed} className="translate-y-1" />
          </div>
          <div className="min-w-0 text-left">
            <p className="truncate text-[14px] font-bold leading-tight" style={{ color: "#FFF7F4" }}>
              {primaryParticipant.name}
            </p>
            <p className="text-[12px] leading-snug" style={{ color: headerMutedColor }}>
              {primaryParticipant.roleLabel}
              {primaryParticipant.isAntagonist ? " · Ketegangan memuncak" : ""}
            </p>
          </div>
        </div>
      );
    }

    return (
      <div className="mt-2 flex justify-center">
        {fallbackIcon}
      </div>
    );
  };

  return (
    <div
      className={
        isResult
          ? "fadein result-overlay pointer-events-auto fixed inset-0 z-[90] overflow-y-auto"
          : "fadein pointer-events-auto fixed inset-0 z-[90] overflow-y-auto px-3.5 pb-6 pt-[max(0.75rem,var(--safe-area-inset-top))] sm:px-4"
      }
      style={{ background: isDarkHeader ? "rgba(42,26,24,0.66)" : "rgba(74,63,53,0.52)", backdropFilter: "blur(2px)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-event-title"
    >
      <div className={isResult ? "flex h-full items-center justify-center" : "flex min-h-full items-center justify-center"}>
        <div
          className={
            isResult
              ? "story-scene-enter result-card relative flex w-full max-w-[448px] flex-col overflow-hidden rounded-[26px] shadow-2xl"
              : "story-scene-enter relative flex max-h-[calc(100dvh-var(--safe-area-inset-top,0px)-1.5rem)] w-full max-w-[448px] flex-col overflow-hidden rounded-[26px] shadow-2xl"
          }
          style={{
            background: theme.surfaceBg,
            border: `2px solid ${theme.border}`,
            boxShadow: isDarkHeader
              ? "0 20px 48px -12px rgba(34,14,12,.5), 0 5px 0 #8E5B55"
              : "0 18px 42px -12px rgba(74,63,53,.32), 0 5px 0 rgba(212,199,177,.92)",
          }}
        >
          {/* THEMED SCENE HEADER */}
          <div
            className="shrink-0 px-4 pb-3 pt-3.5 sm:px-5"
            style={{
              background: theme.headerBg,
              borderBottom: `1.5px solid ${theme.border}`,
            }}
          >
            {/* Quiet unboxed metadata line: Category · Date/Age · Mood */}
            <div
              className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[12px] font-semibold"
              style={{ color: headerMutedColor }}
            >
              <span className="inline-flex min-w-0 items-center gap-1.5" style={{ color: isDarkHeader ? "#FFD9D2" : theme.accentText }}>
                <ThemeIcon theme={themeId} size={13} />
                <span className="truncate font-bold">{categoryLabel || theme.label}</span>
                <span aria-hidden>·</span>
                <span className="font-semibold" style={{ color: headerMutedColor }}>{emotion.mood}</span>
              </span>
              <span className="shrink-0 tabular-nums">{dateLabel}</span>
            </div>

            {/* Event Title */}
            <h2
              id="story-event-title"
              className={
                isResult
                  ? "result-title mt-1.5 text-left font-bold leading-tight [overflow-wrap:anywhere]"
                  : "mt-1.5 text-left text-[clamp(1.22rem,5.2vw,1.5rem)] font-bold leading-tight [overflow-wrap:anywhere]"
              }
              style={{ color: headerTextColor, textWrap: "balance" }}
            >
              {titleText}
            </h2>

            {/* Location line */}
            <p className="mt-1 flex items-center gap-1 text-[12px]" style={{ color: headerMutedColor }}>
              <MapPin size={12} className="shrink-0" aria-hidden />
              <span className="truncate">{locationLabel}</span>
            </p>

            {/* Scene-specific character/context strip */}
            {renderSceneVisual()}
          </div>

          {/* SCROLLABLE STORY BODY */}
          <div className={isResult ? "result-scroll px-4 py-3 sm:px-5" : "min-h-0 flex-1 overflow-y-auto px-4 py-3.5 sm:px-5"}>
            {/* Story Continuity Strip (when continuing a multi-stage arc) */}
            {continuity.isContinuation && !isResult && (
              <div
                className="mb-3 rounded-2xl px-3.5 py-2.5"
                style={{
                  background: theme.accentSoft,
                  border: `1px solid ${theme.border}`,
                }}
              >
                <button
                  type="button"
                  data-sound="none"
                  onClick={() => setContinuityOpen((o) => !o)}
                  aria-expanded={continuityOpen}
                  className="flex min-h-[32px] w-full items-center justify-between gap-2 text-left"
                >
                  <span className="flex min-w-0 items-center gap-1.5 text-[12px] font-bold" style={{ color: theme.accentText }}>
                    <BookOpen size={13} className="shrink-0" aria-hidden />
                    <span className="truncate">
                      {continuity.chapterLabel} · {continuity.arcTitle}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-0.5 text-[12px] font-semibold" style={{ color: theme.accentText }}>
                    {continuityOpen ? "Tutup" : "Kaitan"}
                    {continuityOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </span>
                </button>
                {/* Thin progress indicator */}
                <div className="mt-1.5 flex gap-1" aria-hidden>
                  {Array.from({ length: continuity.totalStages }).map((_, i) => (
                    <span
                      key={i}
                      className="h-1 flex-1 rounded-full"
                      style={{
                        background: i < continuity.stage ? theme.accent : "rgba(74,63,53,.14)",
                      }}
                    />
                  ))}
                </div>
                {!continuityOpen && continuity.previousContext && (
                  <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-snug" style={{ color: "#5C4F43" }}>
                    {naturalText(continuity.previousContext)}
                  </p>
                )}
                {continuityOpen && (
                  <div className="mt-2 space-y-1.5 border-t pt-2 text-[12.5px] leading-snug" style={{ borderColor: theme.border, color: "#4A3F35" }}>
                    {continuity.previousContext && (
                      <p><b>Sebelum ini:</b> {naturalText(continuity.previousContext)}</p>
                    )}
                    {continuity.previousDecisions.length > 0 && (
                      <p><b>Pilihan lepas:</b> {continuity.previousDecisions.map(naturalText).join(" · ")}</p>
                    )}
                    {continuity.newDevelopment && (
                      <p><b>Perkembangan:</b> {naturalText(continuity.newDevelopment)}</p>
                    )}
                    {continuity.unresolvedIssue && (
                      <p style={{ color: theme.accentText }}>{naturalText(continuity.unresolvedIssue)}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Narrative Introduction */}
            {narrative.intro && (
              <p
                className={
                  isResult
                    ? "result-text text-left leading-relaxed"
                    : "text-[15px] leading-[1.62] [overflow-wrap:anywhere]"
                }
                style={{ color: "#4A3F35" }}
              >
                {narrative.intro}
              </p>
            )}

            {/* Character Dialogue Bubble */}
            {narrative.dialogue && (
              <div
                className="mt-3 flex items-start gap-2.5 rounded-2xl rounded-tl-md p-3"
                style={{
                  background: theme.quoteBg,
                  border: `1.5px solid ${theme.border}`,
                }}
              >
                {narrative.dialogue.participant && themeId !== "family" && themeId !== "romance" && themeId !== "social" && (
                  <div
                    className="flex h-10 w-10 shrink-0 items-end justify-center overflow-hidden rounded-full bg-white"
                    style={{ border: `2px solid ${theme.border}` }}
                  >
                    <ClayAvatar
                      age={narrative.dialogue.participant.age}
                      gender={narrative.dialogue.participant.gender}
                      seed={narrative.dialogue.participant.seed}
                      className="translate-y-1"
                    />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-bold leading-none" style={{ color: theme.accentText }}>
                    {narrative.dialogue.speakerName}
                    {narrative.dialogue.roleLabel ? (
                      <span className="font-normal" style={{ color: "#7B6B5A" }}> · {narrative.dialogue.roleLabel}</span>
                    ) : null}
                  </p>
                  <p className="mt-1.5 text-[14.5px] font-medium italic leading-relaxed [overflow-wrap:anywhere]" style={{ color: "#3E342B" }}>
                    “{narrative.dialogue.text}”
                  </p>
                </div>
              </div>
            )}

            {/* Closing Narrative Context */}
            {narrative.closing && (
              <p className="mt-2.5 text-[14.5px] leading-relaxed [overflow-wrap:anywhere]" style={{ color: "#5C4F43" }}>
                {narrative.closing}
              </p>
            )}

            {/* SPM Summary & Slip */}
            {isSpm && ev.slip && spmSummary && (
              <div className="mt-3">
                <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[12.5px] font-bold" style={{ color: "#4A3F35" }}>
                  <span
                    style={{
                      color:
                        spmSummary.category === "Gagal" || spmSummary.category === "Lemah"
                          ? "#B8473D"
                          : spmSummary.category === "Sederhana"
                            ? "#8A6D1C"
                            : "#2F5441",
                    }}
                  >
                    {spmSummary.category}
                  </span>
                  <span aria-hidden style={{ color: "#B8AA98" }}>·</span>
                  <span>{spmSummary.cert ? "Sijil layak" : "Tiada sijil"}</span>
                  <span aria-hidden style={{ color: "#B8AA98" }}>·</span>
                  <span className="tabular-nums">{spmSummary.credits}/{spmSummary.total} kredit</span>
                  <span aria-hidden style={{ color: "#B8AA98" }}>·</span>
                  <span className="tabular-nums">{spmSummary.aCount} A</span>
                  {ev.id === "spm-ulang" && (
                    <>
                      <span aria-hidden style={{ color: "#B8AA98" }}>·</span>
                      <span>Percubaan {spmSummary.attempts || 2}</span>
                    </>
                  )}
                </div>
                <p className="mt-1 text-center text-[12px] leading-snug" style={{ color: "var(--muted)" }}>
                  {spmCertLineText}
                </p>
              </div>
            )}

            {ev.slip && (
              <div className="mono result-slip mt-3 rounded-2xl" style={{ background: "var(--surface2)", border: "1.5px dashed #b9c8ba" }}>
                <p className="result-slip-head">
                  <Landmark size={12} /> SLIP KEPUTUSAN SPM · {game.name.toUpperCase()}
                </p>
                <div className="result-slip-grid">
                  {ev.slip.map((s: any) => (
                    <div key={s.subject} className="result-slip-row">
                      <span>{s.subject}</span>
                      <b className="tabular-nums text-right">{s.grade}</b>
                    </div>
                  ))}
                </div>
                {slipNoteText && <p className="result-slip-note">{slipNoteText}</p>}
              </div>
            )}
          </div>

          {/* INTERACTIVE CHOICES AREA */}
          <div
            className="shrink-0 border-t px-4 pb-3 pt-3 sm:px-5"
            style={{
              background: "#FFFDF8",
              borderColor: "#EFE6D6",
            }}
          >
            <div className={isResult ? "result-choices" : "max-h-[42dvh] space-y-2 overflow-y-auto pr-0.5"}>
              {openChoices.map(({ c, i }: any, renderIdx: number) => {
                const meta = describeChoiceMeta(game, c, themeId);
                const isPrimary = renderIdx === 0;
                const btnBg = isPrimary ? theme.buttonBg : "#FFFFFF";
                const btnFg = isPrimary ? theme.buttonText : "#4A3F35";
                const btnBorder = isPrimary ? "transparent" : theme.border;
                const btnBottom = isPrimary ? theme.buttonBorderBottom : "#D9CEBC";
                const subFg = isPrimary ? "rgba(255,255,255,0.88)" : "#7B6B5A";
                const hintFg = isPrimary ? "rgba(255,255,255,0.92)" : theme.accentText;

                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => onChoose(i)}
                    className={
                      isResult
                        ? "result-choice group flex min-h-[48px] w-full shrink-0 items-center justify-between gap-2.5 rounded-[18px] px-3.5 text-left transition-transform active:translate-y-[2px] active:scale-[0.985]"
                        : "group flex min-h-[54px] w-full items-center justify-between gap-2.5 rounded-[18px] px-4 py-2.5 text-left transition-transform active:translate-y-[2px] active:scale-[0.985]"
                    }
                    style={{
                      background: btnBg,
                      color: btnFg,
                      border: `1.5px solid ${btnBorder}`,
                      borderBottom: `4px solid ${btnBottom}`,
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span
                        className={
                          isResult
                            ? "result-choice-label block font-bold leading-snug"
                            : "block text-[14.5px] font-bold leading-snug"
                        }
                      >
                        {formatChoiceLabel(c)}
                      </span>
                      {(c.sub || meta.hints.length > 0 || meta.toneLabel) && (
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] leading-snug" style={{ color: subFg }}>
                          {c.sub && <span>{naturalText(c.sub)}</span>}
                          {c.sub && meta.hints.length > 0 && <span aria-hidden>·</span>}
                          {meta.hints.length > 0 && (
                            <span className="font-semibold tabular-nums" style={{ color: hintFg }}>
                              {meta.hints.join(" · ")}
                            </span>
                          )}
                          {!c.sub && meta.hints.length === 0 && meta.toneLabel && (
                            <span style={{ color: subFg }}>{meta.toneLabel}</span>
                          )}
                        </span>
                      )}
                    </span>
                    <ArrowRight
                      size={16}
                      className="shrink-0 opacity-75 transition-transform group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </button>
                );
              })}

              {openChoices.length === 0 && (
                <button
                  type="button"
                  onClick={onDismissNoAfford}
                  className="flex min-h-[52px] w-full items-center justify-center rounded-[18px] px-4 py-3 text-center text-[15px] font-bold text-white active:scale-[0.98]"
                  style={{
                    background: theme.buttonBg,
                    borderBottom: `4px solid ${theme.buttonBorderBottom}`,
                  }}
                >
                  Tak mampu buat apa-apa sekarang — teruskan
                </button>
              )}
            </div>

            {/* Footer actions: Kejutkan aku + always-visible Skip Setahun */}
            <div className="mt-2.5 flex items-center gap-2 pt-2" style={{ borderTop: "1px solid #EFE6D6" }}>
              {canSurprise && openChoices.length > 1 && (
                <button
                  type="button"
                  onClick={onSurprise}
                  className="flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold active:scale-95"
                  style={{
                    background: "var(--surface2)",
                    border: "1.5px solid var(--line)",
                    color: "#4A3F35",
                  }}
                >
                  <Dices size={15} aria-hidden />
                  <span>Rawak</span>
                </button>
              )}
              <button
                type="button"
                onClick={onSkipYear}
                aria-label="Skip Setahun"
                className="pointer-events-auto flex min-h-[44px] flex-1 touch-manipulation items-center justify-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-bold active:scale-95"
                style={{
                  background: "var(--gold-soft)",
                  border: "1.5px solid var(--gold)",
                  color: "#5c4a12",
                }}
              >
                <span aria-hidden className="shrink-0 leading-none">⏩</span>
                <span>Skip Setahun</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* Post-choice consequence card: gives players clear, immediate feedback on
   what actually happened and what changed before returning to the life feed. */
export type StoryOutcomeData = {
  title: string;
  choiceLabel: string;
  outcomeText: string;
  theme: StorySceneTheme;
  deltas: OutcomeDelta[];
  continuityNote: string;
  secretRevealed: string;
};

export function StoryOutcomeModal({
  outcome,
  onContinue,
  onOpenJournal,
}: {
  outcome: StoryOutcomeData;
  onContinue: () => void;
  onOpenJournal: () => void;
}) {
  const theme = SCENE_THEMES[outcome.theme];
  return (
    <div
      className="fadein pointer-events-auto fixed inset-0 z-[85] flex items-end justify-center px-3.5 pb-[max(1rem,env(safe-area-inset-bottom,0px))] pt-4 sm:items-center"
      style={{ background: "rgba(74,63,53,0.46)", backdropFilter: "blur(2px)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-outcome-title"
    >
      <div
        className="story-scene-enter w-full max-w-[430px] overflow-hidden rounded-[26px] shadow-2xl"
        style={{
          background: "#FFFDF8",
          border: `2px solid ${theme.border}`,
          boxShadow: "0 18px 40px -12px rgba(74,63,53,.32), 0 5px 0 rgba(212,199,177,.9)",
        }}
      >
        <div
          className="px-5 pb-3 pt-4"
          style={{ background: theme.headerBg, borderBottom: `1px solid ${theme.border}` }}
        >
          <p className="text-[12px] font-bold" style={{ color: outcome.theme === "crisis" ? "#FFD9D2" : theme.accentText }}>
            Kesan Pilihan · {theme.label}
          </p>
          <h3
            id="story-outcome-title"
            className="mt-1 text-[1.15rem] font-bold leading-snug"
            style={{ color: outcome.theme === "crisis" ? "#FFF7F4" : "#4A3F35" }}
          >
            {outcome.choiceLabel || outcome.title}
          </h3>
        </div>

        <div className="px-5 py-4">
          <p className="text-[14.5px] leading-relaxed" style={{ color: "#4A3F35" }}>
            {outcome.outcomeText || "Pilihan kau telah direkodkan dalam cerita hidup."}
          </p>

          {outcome.secretRevealed && (
            <div
              className="mt-3 rounded-2xl px-3.5 py-2.5 text-[13px] leading-snug"
              style={{ background: "#FFF3BE", border: "1.5px solid #E8CF7A", color: "#5c4a12" }}
            >
              <p className="font-bold">Rahsia terbongkar</p>
              <p className="mt-0.5">{outcome.secretRevealed}</p>
            </div>
          )}

          {outcome.deltas.length > 0 && (
            <div
              className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3"
              style={{ borderColor: "#EFE6D6" }}
            >
              {outcome.deltas.map((d) => (
                <div key={d.label} className="min-w-0">
                  <p className="text-[12px] leading-none" style={{ color: "#7B6B5A" }}>{d.label}</p>
                  <p
                    className="mt-1 tabular-nums text-[14.5px] font-bold leading-none"
                    style={{
                      color: d.positive === true ? "#2F6B4E" : d.positive === false ? "#B8473D" : "#4A3F35",
                    }}
                  >
                    {d.value}
                  </p>
                </div>
              ))}
            </div>
          )}

          {outcome.continuityNote && (
            <p className="mt-3 text-[12.5px] font-semibold" style={{ color: theme.accentText }}>
              {outcome.continuityNote}
            </p>
          )}

          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenJournal}
              className="flex min-h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-full px-4 text-[13.5px] font-bold active:scale-95"
              style={{ background: "var(--surface2)", border: "1.5px solid var(--line)", color: "#4A3F35" }}
            >
              <BookOpen size={15} aria-hidden />
              <span>Jurnal</span>
            </button>
            <button
              type="button"
              onClick={onContinue}
              className="flex min-h-[46px] flex-1 items-center justify-center rounded-full px-4 text-[14.5px] font-bold text-white active:scale-[0.98]"
              style={{
                background: theme.buttonBg,
                borderBottom: `4px solid ${theme.buttonBorderBottom}`,
              }}
            >
              Teruskan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
