/* src/components/StoryJournalModal.tsx — Chronological Story Journal & Kenangan
   Replaces the cramped 12-item timeline dump with a full mobile-first journal:
   - Tab 1: Garis Masa (Chronological events, choices, dialogues, consequences + category filter)
   - Tab 2: Alur Cerita (Active/unresolved vs completed storylines + revealed secrets only)
   - Tab 3: Ringkasan (Preserves existing Kenangan autosave, education, finances & people) */

import React, { useMemo, useState } from "react";
import { BookOpen, CheckCircle2, Clock, Sparkles, X } from "lucide-react";
import {
  SCENE_THEMES,
  buildJournalData,
  type JournalArcItem,
  type StorySceneTheme,
} from "../engine/storyPresentation";

type Props = {
  game: any;
  appVersion: string;
  initialTab?: "timeline" | "arcs" | "summary";
  naturalText: (s: any) => string;
  onClose: () => void;
  summaryContent: React.ReactNode;
};

type FilterId = "all" | StorySceneTheme;

const FILTER_OPTIONS: { id: FilterId; label: string }[] = [
  { id: "all", label: "Semua" },
  { id: "family", label: "Keluarga" },
  { id: "romance", label: "Cinta" },
  { id: "career", label: "Kerjaya" },
  { id: "financial", label: "Kewangan" },
  { id: "social", label: "Sosial" },
  { id: "crisis", label: "Genting" },
];

function ArcCard({ arc, naturalText }: { arc: JournalArcItem; naturalText: (s: any) => string }) {
  const theme = SCENE_THEMES[arc.theme];
  const isDone = arc.status === "completed";
  return (
    <div
      className="rounded-2xl p-3.5"
      style={{
        background: "#FFFDF8",
        border: `1.5px solid ${theme.border}`,
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12px] font-bold" style={{ color: theme.accentText }}>
            {arc.categoryLabel} · {arc.stageLabel}
          </p>
          <h4 className="mt-0.5 text-[15px] font-bold leading-snug [overflow-wrap:anywhere]" style={{ color: "#4A3F35" }}>
            {naturalText(arc.title)}
          </h4>
        </div>
        {isDone ? (
          <CheckCircle2 size={18} className="shrink-0" style={{ color: "#4E7D64" }} aria-hidden />
        ) : (
          <Clock size={18} className="shrink-0" style={{ color: theme.accent }} aria-hidden />
        )}
      </div>

      {arc.summary && (
        <p className="mt-1.5 text-[13.5px] leading-relaxed [overflow-wrap:anywhere]" style={{ color: "#5C4F43" }}>
          {naturalText(arc.summary)}
        </p>
      )}

      {arc.participants.length > 0 && (
        <p className="mt-1.5 text-[12px]" style={{ color: "#7B6B5A" }}>
          Watak terlibat: <b style={{ color: "#4A3F35" }}>{arc.participants.join(", ")}</b>
        </p>
      )}

      {arc.decisions.length > 0 && (
        <div className="mt-2.5 border-t pt-2" style={{ borderColor: "#EFE6D6" }}>
          <p className="text-[12px] font-bold" style={{ color: "#4A3F35" }}>Keputusan & kesan</p>
          <ul className="mt-1 space-y-1 text-[12.5px] leading-snug" style={{ color: "#5C4F43" }}>
            {arc.decisions.slice(-3).map((d, idx) => (
              <li key={idx} className="[overflow-wrap:anywhere]">— {naturalText(d)}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const StoryJournalModal = React.memo(function StoryJournalModal({
  game,
  appVersion,
  initialTab = "timeline",
  naturalText,
  onClose,
  summaryContent,
}: Props) {
  const [tab, setTab] = useState<"timeline" | "arcs" | "summary">(initialTab);
  const [filter, setFilter] = useState<FilterId>("all");
  const [majorOnly, setMajorOnly] = useState(false);

  const journal = useMemo(() => buildJournalData(game), [game]);

  const filteredEntries = useMemo(() => {
    return journal.entries.filter((e) => {
      if (filter !== "all" && e.theme !== filter) return false;
      if (majorOnly && !e.isMajor) return false;
      return true;
    });
  }, [journal.entries, filter, majorOnly]);

  /* Group chronological entries by age (newest first inside Journal so recent decisions are instant) */
  const groupedByAge = useMemo(() => {
    const map = new Map<number, typeof filteredEntries>();
    for (const e of filteredEntries) {
      if (!map.has(e.age)) map.set(e.age, []);
      map.get(e.age)!.push(e);
    }
    return [...map.entries()].sort((a, b) => b[0] - a[0]);
  }, [filteredEntries]);

  return (
    <div
      className="fadein fixed inset-0 z-40 px-3 pb-3 pt-[max(0.75rem,var(--safe-area-inset-top))] sm:px-4 sm:pb-4"
      style={{ background: "rgba(32,26,20,0.72)", backdropFilter: "blur(2px)" }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-journal-title"
    >
      <div className="flex h-full min-w-0 items-center justify-center">
        <div
          className="story-scene-enter flex max-h-[calc(100dvh-1.5rem)] w-full min-w-0 max-w-[460px] flex-col overflow-hidden rounded-[26px] shadow-2xl"
          style={{
            background: "linear-gradient(180deg,#FFFDF8,#FAF4E8)",
            border: "2px solid #FFFFFF",
            boxShadow: "0 18px 42px -12px rgba(56,44,30,.4), 0 4px 0 #DFD3BE",
          }}
        >
          {/* Header */}
          <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-3 pt-4">
            <div className="min-w-0">
              <h2 id="story-journal-title" className="flex items-center gap-2 text-lg font-bold" style={{ color: "#4A3F35" }}>
                <BookOpen size={20} style={{ color: "#5E9276" }} aria-hidden />
                <span>Jurnal & Kenangan</span>
              </h2>
              <p className="mt-0.5 text-[12px] tabular-nums" style={{ color: "#7B6B5A" }}>
                Umur {game.age} tahun · {journal.stats.majorMoments} detik penting · Versi {appVersion}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Kenangan"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full active:scale-95"
              style={{ background: "#FFFFFF", border: "1.5px solid #E5DCCB", color: "#4A3F35" }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Segmented Tab Bar */}
          <div className="shrink-0 px-5 pb-3">
            <div
              className="grid grid-cols-3 gap-1 rounded-2xl p-1"
              style={{ background: "#EFE8DC" }}
              role="tablist"
              aria-label="Bahagian jurnal cerita"
            >
              {([
                { id: "timeline" as const, label: "Garis Masa" },
                { id: "arcs" as const, label: `Alur (${journal.stats.activeCount})` },
                { id: "summary" as const, label: "Ringkasan" },
              ]).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(item.id)}
                    className="min-h-[40px] whitespace-nowrap rounded-xl px-2 text-[13px] font-bold transition-colors"
                    style={{
                      background: active ? "#FFFFFF" : "transparent",
                      color: active ? "#4A3F35" : "#7B6B5A",
                      boxShadow: active ? "0 2px 6px rgba(74,63,53,.12)" : "none",
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5 pb-4">
            {tab === "timeline" && (
              <div>
                {/* Filter controls */}
                <div className="mb-3 space-y-2">
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {FILTER_OPTIONS.map((opt) => {
                      const active = filter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFilter(opt.id)}
                          aria-pressed={active}
                          className="min-h-[36px] shrink-0 whitespace-nowrap rounded-full px-3 text-[12.5px] font-bold transition-colors"
                          style={{
                            background: active ? "#4A3F35" : "#FFFFFF",
                            color: active ? "#FAF6F0" : "#5C4F43",
                            border: `1.5px solid ${active ? "#4A3F35" : "#E5DCCB"}`,
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="tabular-nums" style={{ color: "#7B6B5A" }}>
                      {filteredEntries.length} catatan cerita
                    </span>
                    <button
                      type="button"
                      onClick={() => setMajorOnly((m) => !m)}
                      aria-pressed={majorOnly}
                      className="min-h-[34px] rounded-full px-3 text-[12px] font-bold transition-colors"
                      style={{
                        background: majorOnly ? "#E4F0E9" : "transparent",
                        color: majorOnly ? "#2F5441" : "#5C4F43",
                        border: `1px solid ${majorOnly ? "#86B69C" : "#D8CBB3"}`,
                      }}
                    >
                      {majorOnly ? "✓ Detik penting sahaja" : "Detik penting sahaja"}
                    </button>
                  </div>
                </div>

                {groupedByAge.length === 0 ? (
                  <div className="rounded-2xl p-6 text-center" style={{ background: "#FFFDF8", border: "1px dashed #D8CBB3" }}>
                    <p className="text-[14px] font-bold" style={{ color: "#4A3F35" }}>Tiada catatan untuk tapisan ini</p>
                    <p className="mt-1 text-[12.5px]" style={{ color: "#7B6B5A" }}>
                      Teruskan hidup kau untuk menulis babak baharu.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {groupedByAge.map(([age, list]) => (
                      <section key={age} className="story-log-age-section">
                        <h3 className="mb-2 text-[12.5px] font-bold tabular-nums" style={{ color: "#4E7D64" }}>
                          Umur {age} tahun
                        </h3>
                        <div className="space-y-2">
                          {list.map((e) => {
                            const t = SCENE_THEMES[e.theme];
                            return (
                              <article
                                key={e.id}
                                className="rounded-2xl px-3.5 py-3"
                                style={{
                                  background: e.isMajor ? "#FFFDF8" : "#FBF6EC",
                                  border: `1.5px solid ${e.isMajor ? t.border : "#EAE0CE"}`,
                                }}
                              >
                                <div className="flex flex-wrap items-center gap-x-1.5 text-[12px]" style={{ color: t.accentText }}>
                                  <span className="font-bold">{t.label}</span>
                                  {e.isMajor && (
                                    <>
                                      <span aria-hidden style={{ color: "#B8AA98" }}>·</span>
                                      <span className="font-semibold" style={{ color: "#7B6B5A" }}>Detik penting</span>
                                    </>
                                  )}
                                </div>
                                {e.title && (
                                  <h4 className="mt-0.5 text-[14px] font-bold leading-snug [overflow-wrap:anywhere]" style={{ color: "#4A3F35" }}>
                                    {naturalText(e.title)}
                                  </h4>
                                )}
                                {e.choiceLabel && (
                                  <p className="mt-0.5 text-[12.5px] font-semibold [overflow-wrap:anywhere]" style={{ color: t.accentText }}>
                                    Pilihan: {naturalText(e.choiceLabel)}
                                  </p>
                                )}
                                <p className="mt-1 text-[13.5px] leading-relaxed [overflow-wrap:anywhere]" style={{ color: "#5C4F43" }}>
                                  {naturalText(e.text)}
                                </p>
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "arcs" && (
              <div className="space-y-4">
                <section>
                  <h3 className="mb-2 text-[13px] font-bold" style={{ color: "#4A3F35" }}>
                    Belum selesai ({journal.activeArcs.length})
                  </h3>
                  {journal.activeArcs.length === 0 ? (
                    <p className="rounded-2xl px-4 py-3.5 text-[13px]" style={{ background: "#FBF6EC", border: "1px dashed #D8CBB3", color: "#7B6B5A" }}>
                      Tiada alur cerita yang sedang berjalan buat masa ini.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {journal.activeArcs.map((arc) => (
                        <ArcCard key={arc.id} arc={arc} naturalText={naturalText} />
                      ))}
                    </div>
                  )}
                </section>

                <section>
                  <h3 className="mb-2 text-[13px] font-bold" style={{ color: "#4A3F35" }}>
                    Telah selesai ({journal.completedArcs.length})
                  </h3>
                  {journal.completedArcs.length === 0 ? (
                    <p className="rounded-2xl px-4 py-3.5 text-[13px]" style={{ background: "#FBF6EC", border: "1px dashed #D8CBB3", color: "#7B6B5A" }}>
                      Alur cerita yang tamat akan direkodkan di sini.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {journal.completedArcs.map((arc) => (
                        <ArcCard key={arc.id} arc={arc} naturalText={naturalText} />
                      ))}
                    </div>
                  )}
                </section>

                {journal.revealedSecrets.length > 0 && (
                  <section>
                    <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-bold" style={{ color: "#6E4312" }}>
                      <Sparkles size={14} aria-hidden /> Rahsia yang terbongkar
                    </h3>
                    <div className="space-y-2">
                      {journal.revealedSecrets.map((sec) => (
                        <div
                          key={sec.id}
                          className="rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed"
                          style={{ background: "#FFF3BE", border: "1px solid #E8CF7A", color: "#5c4a12" }}
                        >
                          {sec.revealedAge !== null && <b className="mr-1.5">Umur {sec.revealedAge}:</b>}
                          {naturalText(sec.summary)}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {tab === "summary" && <div>{summaryContent}</div>}
          </div>

          {/* Sticky Footer */}
          <div className="shrink-0 border-t px-5 pb-[max(1rem,env(safe-area-inset-bottom,0px))] pt-3" style={{ borderColor: "#EAE0CE", background: "#FFFDF8" }}>
            <button
              type="button"
              onClick={onClose}
              className="clay-btn clay-sage min-h-[48px] w-full rounded-[20px] py-3 text-[15px] font-bold"
            >
              Tutup Jurnal
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export default StoryJournalModal;
