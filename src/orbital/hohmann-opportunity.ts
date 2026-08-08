import type { CelestialBodyId } from "../domain/bodies";
import type { EphemerisReader, StateVector } from "../ephemeris/reader";
import { SECONDS_PER_DAY, SUN_GM_KM3_S2 } from "./constants";
import { dot, norm, type Vector3 } from "./vector";

const J2000_OBLIQUITY_RADIANS = 84381.448 * Math.PI / (180 * 3600);
const PHASE_MATCH_LIMIT_RADIANS = 0.0001 * Math.PI / 180;

export interface HohmannOpportunityInput {
  departureBody: CelestialBodyId;
  arrivalBody: CelestialBodyId;
  selectedEtSeconds: number;
}

export interface HohmannOpportunityResult {
  status: "ok" | "no-opportunity-within-coverage";
  departureOsculatingSemimajorAxisKm: number;
  arrivalOsculatingSemimajorAxisKm: number;
  nominalTransferDays: number;
  requiredDeparturePhaseRadians: number;
  nominalSynodicDays: number;
  searchHorizonDays: number;
  searchWasCoverageClipped: boolean;
  coarseEvaluationCount: number;
  refinementSeedCount: number;
  opportunityEtSeconds: number;
  daysFromSelectedDate: number;
  actualDeparturePhaseRadians: number;
  absolutePhaseResidualRadians: number;
  qualifier: "idealized circular, coplanar comparison";
}

export function toEclipticJ2000(vector: Vector3): Vector3 {
  const cosine = Math.cos(J2000_OBLIQUITY_RADIANS);
  const sine = Math.sin(J2000_OBLIQUITY_RADIANS);
  return [
    vector[0],
    cosine * vector[1] + sine * vector[2],
    -sine * vector[1] + cosine * vector[2],
  ];
}

function eclipticState(reader: EphemerisReader, body: CelestialBodyId, et: number): StateVector {
  const state = reader.stateAt(body, et);
  return {
    positionKm: [...toEclipticJ2000(state.positionKm)],
    velocityKmS: [...toEclipticJ2000(state.velocityKmS)],
  };
}

function semimajorAxisKm(state: StateVector): number {
  const inverse = 2 / norm(state.positionKm) - dot(state.velocityKmS, state.velocityKmS) / SUN_GM_KM3_S2;
  return 1 / inverse;
}

function wrapSigned(angle: number): number {
  return ((angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
}

function longitude(position: Vector3): number {
  return Math.atan2(position[1], position[0]);
}

function goldenMinimum(
  objective: (days: number) => number,
  initialLeft: number,
  initialRight: number,
): readonly [number, number] {
  const ratio = (Math.sqrt(5) - 1) / 2;
  let left = initialLeft;
  let right = initialRight;
  let c = right - ratio * (right - left);
  let d = left + ratio * (right - left);
  let fc = objective(c);
  let fd = objective(d);
  while (right - left > 1 / SECONDS_PER_DAY) {
    if (fc < fd) {
      right = d;
      d = c;
      fd = fc;
      c = right - ratio * (right - left);
      fc = objective(c);
    } else {
      left = c;
      c = d;
      fc = fd;
      d = left + ratio * (right - left);
      fd = objective(d);
    }
  }
  return fc < fd ? [c, fc] : [d, fd];
}

export function findNextHohmannOpportunity(
  reader: EphemerisReader,
  input: HohmannOpportunityInput,
): HohmannOpportunityResult {
  const departureInitial = eclipticState(reader, input.departureBody, input.selectedEtSeconds);
  const arrivalInitial = eclipticState(reader, input.arrivalBody, input.selectedEtSeconds);
  const departureAxis = semimajorAxisKm(departureInitial);
  const arrivalAxis = semimajorAxisKm(arrivalInitial);
  const departureMotion = Math.sqrt(SUN_GM_KM3_S2 / departureAxis ** 3);
  const arrivalMotion = Math.sqrt(SUN_GM_KM3_S2 / arrivalAxis ** 3);
  const transferAxis = (departureAxis + arrivalAxis) / 2;
  const transferSeconds = Math.PI * Math.sqrt(transferAxis ** 3 / SUN_GM_KM3_S2);
  const requiredPhase = wrapSigned(Math.PI - arrivalMotion * transferSeconds);
  const synodicSeconds = 2 * Math.PI / Math.abs(departureMotion - arrivalMotion);
  const availableSeconds = reader.manifest.coverage.endEtSeconds - input.selectedEtSeconds;
  const searchSeconds = Math.max(0, Math.min(synodicSeconds, availableSeconds));
  const searchDays = searchSeconds / SECONDS_PER_DAY;
  const phaseError = (days: number): number => {
    const epoch = input.selectedEtSeconds + days * SECONDS_PER_DAY;
    const departure = eclipticState(reader, input.departureBody, epoch).positionKm;
    const arrival = eclipticState(reader, input.arrivalBody, epoch).positionKm;
    const actual = wrapSigned(longitude(arrival) - longitude(departure));
    return wrapSigned(actual - requiredPhase);
  };

  const grid = Array.from({ length: Math.floor(searchDays) + 1 }, (_, day) => day);
  if (grid.length === 0) grid.push(0);
  if (Math.abs(grid[grid.length - 1]! - searchDays) > 1e-12) grid.push(searchDays);
  const magnitudes = grid.map((day) => Math.abs(phaseError(day)));
  const seeds = new Set<number>([0, grid.length - 1]);
  for (let index = 1; index < grid.length - 1; index += 1) {
    if (magnitudes[index]! <= magnitudes[index - 1]! && magnitudes[index]! <= magnitudes[index + 1]!) {
      seeds.add(index);
    }
  }
  const refined: Array<readonly [number, number]> = [];
  for (const index of [...seeds].sort((a, b) => a - b)) {
    const left = grid[Math.max(0, index - 1)]!;
    const right = grid[Math.min(grid.length - 1, index + 1)]!;
    refined.push(left === right ? [left, magnitudes[index]!] : goldenMinimum((days) => Math.abs(phaseError(days)), left, right));
  }
  refined.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const [bestDays, residual] = refined[0]!;
  const opportunityEtSeconds = input.selectedEtSeconds + bestDays * SECONDS_PER_DAY;
  const departurePosition = eclipticState(reader, input.departureBody, opportunityEtSeconds).positionKm;
  const arrivalPosition = eclipticState(reader, input.arrivalBody, opportunityEtSeconds).positionKm;
  const actualPhase = wrapSigned(longitude(arrivalPosition) - longitude(departurePosition));
  return {
    status: residual <= PHASE_MATCH_LIMIT_RADIANS ? "ok" : "no-opportunity-within-coverage",
    departureOsculatingSemimajorAxisKm: departureAxis,
    arrivalOsculatingSemimajorAxisKm: arrivalAxis,
    nominalTransferDays: transferSeconds / SECONDS_PER_DAY,
    requiredDeparturePhaseRadians: requiredPhase,
    nominalSynodicDays: synodicSeconds / SECONDS_PER_DAY,
    searchHorizonDays: searchDays,
    searchWasCoverageClipped: availableSeconds < synodicSeconds,
    coarseEvaluationCount: grid.length,
    refinementSeedCount: seeds.size,
    opportunityEtSeconds,
    daysFromSelectedDate: bestDays,
    actualDeparturePhaseRadians: actualPhase,
    absolutePhaseResidualRadians: residual,
    qualifier: "idealized circular, coplanar comparison",
  };
}
