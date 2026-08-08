export const CELESTIAL_BODY_IDS = [
  "mercury",
  "venus",
  "earth",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
  "pluto",
] as const;

export type CelestialBodyId = (typeof CELESTIAL_BODY_IDS)[number];

export const CELESTIAL_BODY_LABELS: Record<CelestialBodyId, string> = {
  mercury: "Mercury",
  venus: "Venus",
  earth: "Earth",
  mars: "Mars",
  jupiter: "Jupiter",
  saturn: "Saturn",
  uranus: "Uranus",
  neptune: "Neptune",
  pluto: "Pluto",
};

const celestialBodyIds = new Set<string>(CELESTIAL_BODY_IDS);

export function isCelestialBodyId(value: string): value is CelestialBodyId {
  return celestialBodyIds.has(value);
}

export function bodyLabel(id: CelestialBodyId): string {
  return CELESTIAL_BODY_LABELS[id];
}
