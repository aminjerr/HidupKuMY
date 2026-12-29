/* src/engine/antagonist/reputation.ts — Contextual 5-domain reputation
   engine (personal, community, workplace, social, criminal) with trust-gated
   rumour propagation so loyal allies resist false gossip. Syncs gently with
   existing g.stats.reputasi without overwriting unrelated history. */

import type {
  AntagonistState,
  ContextualReputation,
  ReputationDomain,
  SimGameLike,
} from "./types";

const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(Number.isFinite(v) ? v : 50)));

export function defaultReputation(base = 50): ContextualReputation {
  const b = clamp(base);
  return {
    personal: b,
    community: b,
    workplace: b,
    social: b,
    criminal: 5, /* starts near zero for ordinary citizens */
  };
}

export function ensureReputation(g: SimGameLike, state: AntagonistState): ContextualReputation {
  const base = typeof g.stats?.reputasi === "number" ? g.stats.reputasi : 50;
  if (!state.reputation || typeof state.reputation !== "object") {
    state.reputation = defaultReputation(base);
    return state.reputation;
  }
  const rep = state.reputation;
  rep.personal = clamp(rep.personal);
  rep.community = clamp(rep.community);
  rep.workplace = clamp(rep.workplace);
  rep.social = clamp(rep.social);
  rep.criminal = clamp(typeof rep.criminal === "number" ? rep.criminal : 5);
  return rep;
}

export function applyContextualReputation(
  g: SimGameLike,
  state: AntagonistState,
  deltas: Partial<ContextualReputation>,
): ContextualReputation {
  const rep = ensureReputation(g, state);
  let publicShift = 0;
  let publicWeight = 0;

  (Object.keys(deltas) as ReputationDomain[]).forEach((domain) => {
    const d = deltas[domain];
    if (typeof d !== "number" || !Number.isFinite(d) || d === 0) return;
    rep[domain] = clamp(rep[domain] + Math.round(d));
    if (domain !== "criminal") {
      publicShift += d;
      publicWeight += 1;
    } else if (d > 10) {
      /* Major criminal notoriety mildly hurts public standing */
      publicShift -= Math.round(d * 0.25);
      publicWeight += 1;
    }
  });

  if (publicWeight > 0 && g.stats) {
    const avgShift = Math.round(publicShift / publicWeight);
    const bounded = Math.max(-10, Math.min(10, avgShift));
    const current = typeof g.stats.reputasi === "number" ? g.stats.reputasi : 50;
    g.stats.reputasi = clamp(current + bounded);
  }
  return rep;
}

/* Rumour impact is gated by audience trust & credibility so friends who
   strongly trust the player resist baseless rumours. */
export function applyRumourWithTrustGate(
  g: SimGameLike,
  state: AntagonistState,
  opts: {
    basePenalty: number;
    domain: Exclude<ReputationDomain, "criminal">;
    audienceTrust: number; /* 0..100 */
    spreaderCharisma: number; /* 0..100 */
    isFalse: boolean;
  },
): { appliedDelta: number; resisted: boolean } {
  const credibility = (opts.spreaderCharisma * 0.65) + (opts.isFalse ? 0 : 25);
  const resistance = opts.audienceTrust * 0.85;
  if (opts.isFalse && resistance > credibility + 12) {
    return { appliedDelta: 0, resisted: true };
  }
  const factor = Math.max(0.25, Math.min(1.15, (credibility + 40 - resistance * 0.5) / 80));
  const appliedDelta = -Math.max(1, Math.round(Math.abs(opts.basePenalty) * factor));
  applyContextualReputation(g, state, { [opts.domain]: appliedDelta });
  return { appliedDelta, resisted: false };
}

export function overallReputationScore(rep: ContextualReputation): number {
  return clamp(Math.round((rep.personal + rep.community + rep.workplace + rep.social) / 4));
}
