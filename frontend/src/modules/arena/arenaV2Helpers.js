export const TIER_CONFIG = {
  low: { key: 'low', label: 'Low Level (Nv. 1–4)', minLevel: 1, maxLevel: 4, baseWinPoints: 1 },
  mid: { key: 'mid', label: 'Mid Level (Nv. 5–10)', minLevel: 5, maxLevel: 10, baseWinPoints: 2 },
  high: { key: 'high', label: 'High Level (Nv. 11–20)', minLevel: 11, maxLevel: 20, baseWinPoints: 3 },
};

export function resolveTier(level) {
  if (level <= 4) return 'low';
  if (level <= 10) return 'mid';
  return 'high';
}

export function calculateMatchPoints({ won, level, defeatedLegendaryNpc = false }) {
  if (!won) return 0;
  const base = TIER_CONFIG[resolveTier(level)].baseWinPoints;
  return defeatedLegendaryNpc ? base * 2 : base;
}

export const STRATEGY_LABELS = {
  balanced: 'Equilibrado',
  aggressive: 'Agressivo',
  defensive: 'Defensivo',
};
