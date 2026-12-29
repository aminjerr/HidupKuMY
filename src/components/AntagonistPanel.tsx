/* src/components/AntagonistPanel.tsx — Mobile-first cozy-clay UI for the
   Malaysian Antagonist Engine embedded inside the existing Hubungan panel.
   Provides Direktori, Nemesis Dashboard, Puak (Factions), and full NPC
   Antagonist Profile with all 13 direct player actions. */

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  EyeOff,
  Flame,
  Shield,
  Sparkles,
  Swords,
  Target,
  Users,
} from "lucide-react";
import {
  PERSONALITY_LABELS,
  PERSONALITY_TRAITS,
  PLAYER_ACTIONS,
  RELATIONSHIP_LABELS,
  REPUTATION_LABELS,
  SETTING_LABELS,
  STAGE_LABELS,
  STATUS_LABELS,
  MOTIVATION_LABELS,
  CONFLICT_TYPE_LABELS,
  type AntagonistCategory,
  type ConflictStage,
  type PlayerAntagonistAction,
  type ReputationDomain,
  type SimGameLike,
} from "../engine/antagonist/types";
import {
  getAntagonistDirectory,
  getAntagonistProfile,
  getFactionsOverview,
  getNemesisDashboard,
} from "../engine/antagonist/storyBridge";

type Props = {
  game: SimGameLike;
  onAction: (npcId: string, action: PlayerAntagonistAction) => string;
  onDismissPopup: () => void;
};

type SubTab = "direktori" | "nemesis" | "puak";

const CATEGORY_LABELS: Record<"all" | AntagonistCategory, string> = {
  all: "Semua",
  social: "Sosial",
  criminal: "Jenayah",
  fictional: "Fiksyen",
};

function stageStyle(stage: ConflictStage): { bg: string; fg: string; border: string } {
  if (stage >= 5) return { bg: "#fce7e7", fg: "#8f1d1d", border: "#e29999" };
  if (stage === 4) return { bg: "#fdece3", fg: "#9a3412", border: "#eab090" };
  if (stage === 3) return { bg: "#fef3dc", fg: "#92400e", border: "#e6c37a" };
  if (stage === 2) return { bg: "#fdf5e6", fg: "#7c5a18", border: "#dfc999" };
  return { bg: "var(--surface2)", fg: "var(--navy)", border: "var(--line)" };
}

function StageBadge({ stage }: { stage: ConflictStage }) {
  const s = stageStyle(stage);
  const Icon = stage >= 5 ? Flame : stage >= 3 ? AlertTriangle : Shield;
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold"
      style={{ background: s.bg, color: s.fg, border: `1px solid ${s.border}` }}
    >
      <Icon size={12} />
      T{stage} {STAGE_LABELS[stage]}
    </span>
  );
}

const AntagonistPanel = React.memo(function AntagonistPanel({ game, onAction, onDismissPopup }: Props) {
  const [tab, setTab] = useState<SubTab>("direktori");
  const [catFilter, setCatFilter] = useState<"all" | AntagonistCategory>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string>("");

  const directory = useMemo(() => getAntagonistDirectory(game), [game]);
  const dashboard = useMemo(() => getNemesisDashboard(game), [game]);
  const factions = useMemo(() => getFactionsOverview(game), [game]);
  const detail = useMemo(
    () => (selectedId ? getAntagonistProfile(game, selectedId) : null),
    [game, selectedId],
  );
  const state = game.antagonist;
  const filtered = catFilter === "all" ? directory : directory.filter((d) => d.category === catFilter);

  const runAction = (npcId: string, action: PlayerAntagonistAction) => {
    const msg = onAction(npcId, action);
    if (msg) setFeedback(msg);
  };

  /* ===== Detailed Antagonist Profile View ===== */
  if (detail) {
    const { profile, name, archetype, relationship, npcToNpcRelationships, faction, conflicts, oneSided } = detail;
    const memoriesDesc = [...profile.memories].reverse();
    const relLabel = relationship ? RELATIONSHIP_LABELS[relationship.state] : "Neutral";
    return (
      <div className="mt-3 space-y-3">
        <button
          onClick={() => { setSelectedId(null); setFeedback(""); }}
          className="flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs font-extrabold active:scale-95"
          style={{ background: "var(--surface2)", border: "1.5px solid var(--line)", color: "var(--navy)" }}
        >
          <ArrowLeft size={15} /> Kembali ke senarai
        </button>

        {/* Identity & stage header */}
        <div className="rounded-2xl p-3.5" style={{ background: "var(--surface2)", border: "1.5px solid var(--line)" }}>
          <div className="flex items-start gap-3">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-2xl"
              style={{ border: "1.5px solid var(--line)" }}
            >
              {detail.npc?.avatar || "🙂"}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-extrabold leading-snug [overflow-wrap:anywhere]">{name}</p>
              <p className="text-xs leading-snug" style={{ color: "var(--muted)" }}>
                {archetype.label} · umur {detail.npc?.age ?? "?"} · {detail.npc?.job || detail.npc?.relationToPlayer || "Kenalan"}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <StageBadge stage={profile.stage} />
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                  style={{ background: "#fff", border: "1px solid var(--line)", color: "var(--muted)" }}
                >
                  {STATUS_LABELS[profile.status]}
                </span>
                {oneSided && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
                    style={{ background: "#fff", border: "1px solid #dfc999", color: "#7c5a18" }}
                  >
                    <EyeOff size={11} /> Permusuhan sehala
                  </span>
                )}
              </div>
            </div>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
            {archetype.description}
          </p>
          <div className="mt-2.5">
            <div className="flex justify-between text-[11px] font-bold" style={{ color: "var(--muted)" }}>
              <span>Tekanan konflik</span>
              <span className="mono">{profile.pressure}/100</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-white">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${profile.pressure}%`,
                  background: profile.stage >= 4 ? "#c2410c" : profile.stage >= 2 ? "#d97706" : "var(--blue)",
                }}
              />
            </div>
          </div>
        </div>

        {feedback && (
          <div
            className="rounded-2xl bg-white p-3 text-xs font-bold leading-relaxed"
            style={{ border: "1.5px solid var(--blue)", color: "var(--navy)" }}
          >
            {feedback}
          </div>
        )}

        {/* 13 Direct Player Actions */}
        <div className="rounded-2xl bg-white p-3" style={{ border: "1.5px solid var(--line)" }}>
          <h4 className="flex items-center gap-1.5 text-xs font-extrabold" style={{ color: "var(--navy)" }}>
            <Swords size={14} style={{ color: "var(--blue)" }} /> Tindakan Anda
          </h4>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {PLAYER_ACTIONS.map((act) => (
              <button
                key={act.id}
                onClick={() => runAction(profile.npcId, act.id)}
                className="flex min-h-[44px] flex-col items-start justify-center rounded-xl px-2.5 py-1.5 text-left active:scale-[0.98]"
                style={{ background: "var(--surface2)", border: "1.5px solid var(--line)" }}
              >
                <span className="text-xs font-extrabold leading-tight" style={{ color: "var(--navy)" }}>
                  {act.label}
                </span>
                <span className="text-[10px] leading-tight" style={{ color: "var(--muted)" }}>
                  {act.shortDesc}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Relationship & Motivation */}
        <div className="rounded-2xl bg-white p-3 text-xs" style={{ border: "1.5px solid var(--line)" }}>
          <h4 className="flex items-center gap-1.5 font-extrabold" style={{ color: "var(--navy)" }}>
            <Target size={14} style={{ color: "var(--blue)" }} /> Hubungan & Motivasi
          </h4>
          <div className="mt-2 space-y-1.5 leading-relaxed">
            <p>
              <b>Status hubungan:</b> {relLabel} (skor <span className="mono">{relationship?.score ?? 0}</span> · percaya <span className="mono">{relationship?.trust ?? 50}</span>)
              {relationship?.alliance ? " · Sekutu" : ""}
              {relationship?.betrayed ? " · Pernah mengkhianati" : ""}
              {relationship?.familyRivalry ? " · Konflik keluarga" : ""}
            </p>
            <p>
              <b>Motivasi utama:</b> {MOTIVATION_LABELS[profile.motivation.primary]} (keamatan <span className="mono">{profile.motivation.intensity}</span>)
              {profile.motivation.secondary.length > 0 && (
                <> · <b>Sampingan:</b> {profile.motivation.secondary.map((m) => MOTIVATION_LABELS[m]).join(", ")}</>
              )}
            </p>
            <p>
              <b>Matlamat peribadi:</b> {profile.independentGoal} · <b>Lokasi:</b> {SETTING_LABELS[profile.setting]}
            </p>
            {faction && (
              <p>
                <b>Puak:</b> {faction.name} ({faction.hierarchy[profile.npcId] || "ahli"})
              </p>
            )}
            {profile.motivation.history.length > 0 && (
              <p style={{ color: "var(--muted)" }}>
                <b>Perubahan motivasi:</b> {profile.motivation.history.slice(-2).map((h) => `${MOTIVATION_LABELS[h.from]} → ${MOTIVATION_LABELS[h.to]} (umur ${h.age})`).join(" · ")}
              </p>
            )}
            {npcToNpcRelationships.length > 0 && (
              <p style={{ color: "var(--muted)" }}>
                <b>Kaitan dengan NPC lain:</b>{" "}
                {npcToNpcRelationships.slice(0, 4).map((r) => `${r.otherName} (${RELATIONSHIP_LABELS[r.state as keyof typeof RELATIONSHIP_LABELS] || r.state}${r.secret ? ", rahsia" : ""})`).join(", ")}
              </p>
            )}
          </div>
        </div>

        {/* 14-Trait Personality Overview */}
        <div className="rounded-2xl bg-white p-3" style={{ border: "1.5px solid var(--line)" }}>
          <h4 className="flex items-center gap-1.5 text-xs font-extrabold" style={{ color: "var(--navy)" }}>
            <Sparkles size={14} style={{ color: "var(--blue)" }} /> Profil Personaliti (14 Sifat)
          </h4>
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
            {PERSONALITY_TRAITS.map((trait) => {
              const val = profile.personality[trait];
              return (
                <div key={trait} className="text-[11px]">
                  <div className="flex justify-between font-bold">
                    <span style={{ color: "var(--navy)" }}>{PERSONALITY_LABELS[trait]}</span>
                    <span className="mono" style={{ color: "var(--muted)" }}>{val}</span>
                  </div>
                  <div className="mt-0.5 h-1.5 rounded-full" style={{ background: "var(--line)" }}>
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${val}%`,
                        background: val >= 70 ? "#d97706" : "var(--blue)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Conflict History */}
        <div className="rounded-2xl bg-white p-3 text-xs" style={{ border: "1.5px solid var(--line)" }}>
          <h4 className="font-extrabold" style={{ color: "var(--navy)" }}>
            Sejarah Konflik ({conflicts.length})
          </h4>
          {conflicts.length === 0 ? (
            <p className="mt-1.5" style={{ color: "var(--muted)" }}>Tiada konflik aktif direkodkan lagi.</p>
          ) : (
            <div className="mt-2 space-y-2">
              {conflicts.map((cf) => (
                <div key={cf.id} className="rounded-xl p-2.5" style={{ background: "var(--surface2)", border: "1px solid var(--line)" }}>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-extrabold">{CONFLICT_TYPE_LABELS[cf.type]}</span>
                    <StageBadge stage={cf.stage} />
                  </div>
                  <p className="mt-1" style={{ color: "var(--muted)" }}>
                    {SETTING_LABELS[cf.setting]} · bermula umur {cf.startAge} · {cf.status === "resolved" ? "Selesai" : cf.status === "permanent" ? "Kekal" : "Aktif"}
                  </p>
                  {cf.escalationHistory.length > 0 && (
                    <p className="mt-1 text-[11px]" style={{ color: "var(--muted)" }}>
                      Peralihan terakhir: T{cf.escalationHistory[cf.escalationHistory.length - 1].fromStage} → T{cf.escalationHistory[cf.escalationHistory.length - 1].toStage} (umur {cf.escalationHistory[cf.escalationHistory.length - 1].age})
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Memory Timeline */}
        <div className="rounded-2xl bg-white p-3 text-xs" style={{ border: "1.5px solid var(--line)" }}>
          <h4 className="flex items-center gap-1.5 font-extrabold" style={{ color: "var(--navy)" }}>
            <Clock size={14} style={{ color: "var(--blue)" }} /> Garis Masa Ingatan ({memoriesDesc.length})
          </h4>
          {memoriesDesc.length === 0 ? (
            <p className="mt-1.5" style={{ color: "var(--muted)" }}>Belum ada ingatan penting disimpan.</p>
          ) : (
            <div className="mt-2 space-y-1.5">
              {memoriesDesc.slice(0, 10).map((m) => (
                <div key={m.id} className="rounded-xl p-2" style={{ background: "var(--surface2)", border: "1px solid var(--line)" }}>
                  <p className="leading-snug">{m.summary}</p>
                  <p className="mt-0.5 text-[10px] font-bold" style={{ color: "var(--muted)" }}>
                    Umur {m.age} · kesan <span className="mono">{m.emotionalImpact > 0 ? `+${m.emotionalImpact}` : m.emotionalImpact}</span> · kekuatan <span className="mono">{m.strength}%</span>
                    {m.permanent ? " · Kekal" : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ===== Main Antagonist Hub (Direktori / Nemesis / Puak) ===== */
  return (
    <div className="mt-3 space-y-3">
      {/* Pending high-severity conflict banner */}
      {state?.pendingPopup && (
        <div className="rounded-2xl p-3.5" style={{ background: "#fdece3", border: "1.5px solid #eab090" }}>
          <p className="text-xs font-extrabold" style={{ color: "#9a3412" }}>{state.pendingPopup.title}</p>
          <p className="mt-1 text-xs leading-relaxed" style={{ color: "#7c2d12" }}>{state.pendingPopup.text}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {state.pendingPopup.actions.map((a) => (
              <button
                key={a.id}
                onClick={() => {
                  const msg = onAction(state.pendingPopup!.npcId, a.id);
                  if (msg) setFeedback(msg);
                  onDismissPopup();
                }}
                className="min-h-[38px] rounded-xl bg-white px-3 text-xs font-extrabold active:scale-95"
                style={{ border: "1.5px solid #eab090", color: "#9a3412" }}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className="rounded-2xl bg-white p-3 text-xs font-bold leading-relaxed"
          style={{ border: "1.5px solid var(--blue)", color: "var(--navy)" }}
        >
          {feedback}
        </div>
      )}

      {/* Sub-tab switch */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl p-1" style={{ background: "var(--surface2)", border: "1.5px solid var(--line)" }}>
        {([
          ["direktori", `Direktori (${directory.length})`],
          ["nemesis", `Nemesis (${dashboard.nemeses.length})`],
          ["puak", `Puak (${factions.filter((f) => f.active).length})`],
        ] as [SubTab, string][]).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className="min-h-[38px] rounded-xl text-[11px] font-extrabold active:scale-95"
            style={{
              background: tab === id ? "#fff" : "transparent",
              color: tab === id ? "var(--navy)" : "var(--muted)",
              boxShadow: tab === id ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ===== DIREKTORI ===== */}
      {tab === "direktori" && (
        <>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {(["all", "social", "criminal", "fictional"] as const).map((cat) => (
              <button
                key={cat}
                onClick={() => setCatFilter(cat)}
                className="min-h-[34px] shrink-0 rounded-full px-3 text-[11px] font-extrabold active:scale-95"
                style={{
                  background: catFilter === cat ? "var(--blue)" : "var(--surface2)",
                  color: catFilter === cat ? "#fff" : "var(--navy)",
                  border: `1.5px solid ${catFilter === cat ? "var(--blue)" : "var(--line)"}`,
                }}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-2xl p-4 text-center text-xs leading-relaxed" style={{ background: "var(--surface2)", color: "var(--muted)" }}>
              Hidup anda tenang buat masa ini. Tiada antagonis aktif dalam kategori ini — konflik akan muncul secara semula jadi apabila cerita berkembang.
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((item) => (
                <button
                  key={item.npcId}
                  onClick={() => { setSelectedId(item.npcId); setFeedback(""); }}
                  className="flex w-full items-start gap-2.5 rounded-2xl p-3 text-left active:scale-[0.99]"
                  style={{ background: "var(--surface2)", border: "1.5px solid var(--line)" }}
                >
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-lg"
                    style={{ border: "1px solid var(--line)" }}
                  >
                    {item.avatar}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-sm font-extrabold leading-snug [overflow-wrap:anywhere]">{item.name}</span>
                      <StageBadge stage={item.stage} />
                    </div>
                    <p className="mt-0.5 text-[11px]" style={{ color: "var(--muted)" }}>
                      {item.archetypeLabel} · {item.primaryMotivationLabel} · {item.statusLabel}
                      {item.factionName ? ` · ${item.factionName}` : ""}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug" style={{ color: "var(--navy)" }}>
                      {item.latestMemory}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* ===== NEMESIS & REPUTATION DASHBOARD ===== */}
      {tab === "nemesis" && (
        <div className="space-y-3">
          {state && (
            <div className="rounded-2xl p-3" style={{ background: "var(--surface2)", border: "1.5px solid var(--line)" }}>
              <h4 className="text-xs font-extrabold" style={{ color: "var(--navy)" }}>
                Reputasi Kontekstual (Purata <span className="mono">{dashboard.reputationOverall}</span>)
              </h4>
              <div className="mt-2 space-y-1.5">
                {(Object.keys(REPUTATION_LABELS) as ReputationDomain[]).map((domain) => {
                  const val = state.reputation[domain];
                  return (
                    <div key={domain} className="grid grid-cols-[88px_1fr_32px] items-center gap-2 text-[11px]">
                      <span className="font-bold" style={{ color: "var(--navy)" }}>{REPUTATION_LABELS[domain]}</span>
                      <div className="h-2 rounded-full bg-white">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${val}%`,
                            background: domain === "criminal" ? "#9a3412" : "var(--blue)",
                          }}
                        />
                      </div>
                      <span className="mono text-right font-bold" style={{ color: "var(--muted)" }}>{val}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-white p-3" style={{ border: "1.5px solid var(--line)" }}>
            <h4 className="flex items-center gap-1.5 text-xs font-extrabold" style={{ color: "var(--navy)" }}>
              <Flame size={14} style={{ color: "#9a3412" }} /> Senarai Nemesis ({dashboard.nemeses.length})
            </h4>
            {dashboard.nemeses.length === 0 ? (
              <p className="mt-1.5 text-xs" style={{ color: "var(--muted)" }}>Tiada Nemesis peribadi setakat ini.</p>
            ) : (
              <div className="mt-2 space-y-2">
                {dashboard.nemeses.map((n) => (
                  <button
                    key={n.npcId}
                    onClick={() => setSelectedId(n.npcId)}
                    className="flex w-full items-center justify-between rounded-xl p-2.5 text-left active:scale-[0.99]"
                    style={{ background: "#fce7e7", border: "1px solid #e29999" }}
                  >
                    <span className="text-xs font-extrabold" style={{ color: "#8f1d1d" }}>{n.name}</span>
                    <span className="text-[11px] font-bold" style={{ color: "#8f1d1d" }}>{n.archetypeLabel}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-white p-3 text-xs" style={{ border: "1.5px solid var(--line)" }}>
            <h4 className="font-extrabold" style={{ color: "var(--navy)" }}>
              Konflik Aktif ({dashboard.activeConflicts.length})
            </h4>
            {dashboard.activeConflicts.length === 0 ? (
              <p className="mt-1.5" style={{ color: "var(--muted)" }}>Tiada konflik aktif yang sedang memuncak.</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {dashboard.activeConflicts.map((c) => (
                  <div key={c.id} className="rounded-xl p-2.5" style={{ background: "var(--surface2)", border: "1px solid var(--line)" }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold">{c.typeLabel}</span>
                      <StageBadge stage={c.stage} />
                    </div>
                    <p className="mt-0.5 text-[11px]" style={{ color: "var(--muted)" }}>
                      {c.initiatorName} vs {c.targetName} · {c.settingLabel}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===== PUAK (FACTIONS) ===== */}
      {tab === "puak" && (
        <div className="space-y-2">
          {factions.length === 0 ? (
            <div className="rounded-2xl p-4 text-center text-xs leading-relaxed" style={{ background: "var(--surface2)", color: "var(--muted)" }}>
              Belum ada kumpulan atau puak terbentuk. Puak hanya muncul secara dinamik apabila NPC dewasa atau klik sosial berkembang.
            </div>
          ) : (
            factions.map((f) => (
              <div
                key={f.id}
                className="rounded-2xl p-3 text-xs"
                style={{ background: f.active ? "var(--surface2)" : "#f6f5f2", border: "1.5px solid var(--line)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-extrabold" style={{ color: "var(--navy)" }}>
                    <Users size={14} style={{ color: "var(--blue)" }} /> {f.name}
                  </span>
                  <span className="text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                    {f.active ? f.kindLabel : "Dibubarkan"}
                  </span>
                </div>
                <p className="mt-1" style={{ color: "var(--muted)" }}>
                  {f.settingLabel} · Ketua: <b>{f.leaderName}</b> · Ahli: {f.memberIds.length}
                </p>
                {f.active && (
                  <p className="mt-1 text-[11px]" style={{ color: "var(--muted)" }}>
                    Pengaruh <span className="mono">{f.influence}</span> · Reputasi <span className="mono">{f.reputation}</span> · Kesetiaan <span className="mono">{f.loyalty}</span>
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
});

export default AntagonistPanel;
