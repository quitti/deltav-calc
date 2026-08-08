import type { CelestialBodyId } from "../domain/bodies";
import { EphemerisRangeError, type EphemerisReader } from "../ephemeris/reader";
import { SECONDS_PER_DAY, SUN_GM_KM3_S2 } from "./constants";
import type { PlaneMode } from "./endpoint-orbit";
import { TransferFailure, type TransferFailureCode } from "./failures";
import { calculateFixedTransfer, type FixedTransferResult } from "./transfer";
import { norm } from "./vector";

const TIE_LIMIT_KM_S = 1e-9;
const REFINEMENT_TOLERANCE_DAYS = 1 / SECONDS_PER_DAY;

export interface TransferSearchInput {
  departureBody: CelestialBodyId;
  arrivalBody: CelestialBodyId;
  departureEtSeconds: number;
  configuredMaximumDays: number;
  planeMode: PlaneMode;
}

export interface TransferCandidate {
  durationDays: number;
  objectiveKmS: number;
  transfer: FixedTransferResult;
}

export interface DurationSearchResult {
  status: "ok" | "no-valid-transfer";
  horizonDays: number;
  best: TransferCandidate | null;
  coarseEvaluationCount: number;
  refinementSeedCount: number;
  invalidEvaluationCount: number;
  rejectionReasons: Partial<Record<TransferFailureCode, number>>;
}

export interface TransferOptionsResult {
  primary: DurationSearchResult;
  lowDeltaV: DurationSearchResult | null;
  nominalHohmannDays: number;
  availableArrivalCoverageDays: number;
}

function bodyGm(reader: EphemerisReader, body: CelestialBodyId): number {
  const record = reader.manifest.bodies.find((candidate) => candidate.id === body);
  if (record === undefined) throw new TransferFailure("invalid-input", `Missing GM for ${body}`);
  return record.gmKm3S2;
}

function evaluateCandidate(
  reader: EphemerisReader,
  input: TransferSearchInput,
  durationDays: number,
): TransferCandidate {
  const arrivalEtSeconds = input.departureEtSeconds + durationDays * SECONDS_PER_DAY;
  const departureState = reader.stateAt(input.departureBody, input.departureEtSeconds);
  const arrivalState = reader.stateAt(input.arrivalBody, arrivalEtSeconds);
  const transfer = calculateFixedTransfer({
    departure: { ...departureState, gmKm3S2: bodyGm(reader, input.departureBody) },
    arrival: { ...arrivalState, gmKm3S2: bodyGm(reader, input.arrivalBody) },
    departureEtSeconds: input.departureEtSeconds,
    arrivalEtSeconds,
    planeMode: input.planeMode,
  });
  return { durationDays, objectiveKmS: transfer.totalDeltaVKmS, transfer };
}

function failureCode(error: unknown): TransferFailureCode {
  if (error instanceof TransferFailure) return error.code;
  if (error instanceof EphemerisRangeError) return "ephemeris-range";
  return "non-convergence";
}

export function isBetterSearchValue(
  candidate: { objectiveKmS: number; durationDays: number; departureEtSeconds?: number },
  current: { objectiveKmS: number; durationDays: number; departureEtSeconds?: number } | null,
): boolean {
  return current === null
    || candidate.objectiveKmS < current.objectiveKmS - TIE_LIMIT_KM_S
    || (
      Math.abs(candidate.objectiveKmS - current.objectiveKmS) <= TIE_LIMIT_KM_S
      && (
        candidate.durationDays < current.durationDays
        || (
          Math.abs(candidate.durationDays - current.durationDays) <= REFINEMENT_TOLERANCE_DAYS
          && candidate.departureEtSeconds !== undefined
          && current.departureEtSeconds !== undefined
          && candidate.departureEtSeconds < current.departureEtSeconds
        )
      )
    );
}

export function searchTransferDuration(
  reader: EphemerisReader,
  input: TransferSearchInput,
  requestedHorizonDays = input.configuredMaximumDays,
  shouldCancel: () => boolean = () => false,
): DurationSearchResult {
  const availableDays = Math.max(
    0,
    (reader.manifest.coverage.endEtSeconds - input.departureEtSeconds) / SECONDS_PER_DAY,
  );
  const horizonDays = Math.min(requestedHorizonDays, availableDays);
  if (!(horizonDays >= 1)) {
    return {
      status: "no-valid-transfer",
      horizonDays,
      best: null,
      coarseEvaluationCount: 0,
      refinementSeedCount: 0,
      invalidEvaluationCount: 0,
      rejectionReasons: { "ephemeris-range": 1 },
    };
  }
  const grid = Array.from({ length: Math.floor(horizonDays) }, (_, index) => index + 1);
  if (!Number.isInteger(horizonDays)) grid.push(horizonDays);
  const cache = new Map<string, TransferCandidate | null>();
  let invalidEvaluationCount = 0;
  const rejectionReasons: Partial<Record<TransferFailureCode, number>> = {};
  const evaluate = (durationDays: number): TransferCandidate | null => {
    if (shouldCancel()) throw new TransferFailure("cancelled", "Transfer search cancelled");
    const key = durationDays.toFixed(12);
    const cached = cache.get(key);
    if (cached !== undefined || cache.has(key)) return cached ?? null;
    try {
      const candidate = evaluateCandidate(reader, input, durationDays);
      cache.set(key, candidate);
      return candidate;
    } catch (error) {
      invalidEvaluationCount += 1;
      const code = failureCode(error);
      rejectionReasons[code] = (rejectionReasons[code] ?? 0) + 1;
      cache.set(key, null);
      return null;
    }
  };
  const coarse = grid.map(evaluate);
  const seeds = new Set<number>();
  if (coarse[0] !== null) seeds.add(0);
  if (coarse[coarse.length - 1] !== null) seeds.add(coarse.length - 1);
  for (let index = 1; index < coarse.length - 1; index += 1) {
    const current = coarse[index];
    if (current === null || current === undefined) continue;
    const left = coarse[index - 1];
    const right = coarse[index + 1];
    if (
      (left === null || left === undefined || current.objectiveKmS <= left.objectiveKmS)
      && (right === null || right === undefined || current.objectiveKmS <= right.objectiveKmS)
    ) seeds.add(index);
  }
  const candidates = coarse.filter((candidate): candidate is TransferCandidate => candidate !== null);
  const ratio = (Math.sqrt(5) - 1) / 2;
  for (const index of seeds) {
    let left = grid[Math.max(0, index - 1)]!;
    let right = grid[Math.min(grid.length - 1, index + 1)]!;
    if (left === right) continue;
    let c = right - ratio * (right - left);
    let d = left + ratio * (right - left);
    let fc = evaluate(c);
    let fd = evaluate(d);
    while (right - left > REFINEMENT_TOLERANCE_DAYS) {
      if ((fc?.objectiveKmS ?? Infinity) < (fd?.objectiveKmS ?? Infinity)) {
        right = d;
        d = c;
        fd = fc;
        c = right - ratio * (right - left);
        fc = evaluate(c);
      } else {
        left = c;
        c = d;
        fc = fd;
        d = left + ratio * (right - left);
        fd = evaluate(d);
      }
    }
    if (fc !== null) candidates.push(fc);
    if (fd !== null) candidates.push(fd);
  }
  let best: TransferCandidate | null = null;
  for (const candidate of candidates) if (isBetterSearchValue(candidate, best)) best = candidate;
  return {
    status: best === null ? "no-valid-transfer" : "ok",
    horizonDays,
    best,
    coarseEvaluationCount: grid.length,
    refinementSeedCount: seeds.size,
    invalidEvaluationCount,
    rejectionReasons,
  };
}

export function nominalHohmannDurationDays(
  reader: EphemerisReader,
  departureBody: CelestialBodyId,
  arrivalBody: CelestialBodyId,
  departureEtSeconds: number,
): number {
  const departureRadius = norm(reader.stateAt(departureBody, departureEtSeconds).positionKm);
  const arrivalRadius = norm(reader.stateAt(arrivalBody, departureEtSeconds).positionKm);
  const transferAxis = (departureRadius + arrivalRadius) / 2;
  return Math.PI * Math.sqrt(transferAxis ** 3 / SUN_GM_KM3_S2) / SECONDS_PER_DAY;
}

export function calculateTransferOptions(
  reader: EphemerisReader,
  input: TransferSearchInput,
  includeLowDeltaV: boolean,
): TransferOptionsResult {
  const nominalHohmannDays = nominalHohmannDurationDays(
    reader,
    input.departureBody,
    input.arrivalBody,
    input.departureEtSeconds,
  );
  const availableArrivalCoverageDays = Math.max(
    0,
    (reader.manifest.coverage.endEtSeconds - input.departureEtSeconds) / SECONDS_PER_DAY,
  );
  return {
    primary: searchTransferDuration(reader, input, input.configuredMaximumDays),
    lowDeltaV: includeLowDeltaV
      ? searchTransferDuration(
          reader,
          input,
          Math.max(input.configuredMaximumDays, 2 * nominalHohmannDays),
        )
      : null,
    nominalHohmannDays,
    availableArrivalCoverageDays,
  };
}

export interface BestDaySearchResult {
  candidateCount: number;
  winner: (TransferCandidate & { departureEtSeconds: number; offsetDays: number }) | null;
}

export function searchBestDepartureDay(
  reader: EphemerisReader,
  input: TransferSearchInput,
  onProgress: (completed: number, total: number) => void = () => undefined,
  shouldCancel: () => boolean = () => false,
): BestDaySearchResult {
  const availableOffsets = Math.max(
    0,
    Math.floor((reader.manifest.coverage.endEtSeconds - input.departureEtSeconds) / SECONDS_PER_DAY) + 1,
  );
  const candidateCount = Math.min(365, availableOffsets);
  let winner: BestDaySearchResult["winner"] = null;
  for (let offsetDays = 0; offsetDays < candidateCount; offsetDays += 1) {
    if (shouldCancel()) throw new TransferFailure("cancelled", "Best-day search cancelled");
    const departureEtSeconds = input.departureEtSeconds + offsetDays * SECONDS_PER_DAY;
    const result = searchTransferDuration(
      reader,
      { ...input, departureEtSeconds },
      input.configuredMaximumDays,
      shouldCancel,
    );
    const candidate = result.best === null ? null : { ...result.best, departureEtSeconds, offsetDays };
    if (
      candidate !== null
      && isBetterSearchValue(candidate, winner)
    ) winner = candidate;
    onProgress(offsetDays + 1, candidateCount);
  }
  return { candidateCount, winner };
}

export async function searchBestDepartureDayAsync(
  reader: EphemerisReader,
  input: TransferSearchInput,
  onProgress: (completed: number, total: number) => void = () => undefined,
  shouldCancel: () => boolean = () => false,
  yieldControl: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, 0)),
): Promise<BestDaySearchResult> {
  const availableOffsets = Math.max(
    0,
    Math.floor((reader.manifest.coverage.endEtSeconds - input.departureEtSeconds) / SECONDS_PER_DAY) + 1,
  );
  const candidateCount = Math.min(365, availableOffsets);
  let winner: BestDaySearchResult["winner"] = null;
  for (let offsetDays = 0; offsetDays < candidateCount; offsetDays += 1) {
    if (shouldCancel()) throw new TransferFailure("cancelled", "Best-day search cancelled");
    const departureEtSeconds = input.departureEtSeconds + offsetDays * SECONDS_PER_DAY;
    const result = searchTransferDuration(
      reader,
      { ...input, departureEtSeconds },
      input.configuredMaximumDays,
      shouldCancel,
    );
    const candidate = result.best === null ? null : { ...result.best, departureEtSeconds, offsetDays };
    if (
      candidate !== null
      && isBetterSearchValue(candidate, winner)
    ) winner = candidate;
    onProgress(offsetDays + 1, candidateCount);
    await yieldControl();
  }
  return { candidateCount, winner };
}
