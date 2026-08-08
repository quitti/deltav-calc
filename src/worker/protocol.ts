import type { TransferOptionsResult, TransferSearchInput, BestDaySearchResult } from "../orbital/transfer-search";
import type { CelestialBodyId } from "../domain/bodies";
import type { HohmannOpportunityResult } from "../orbital/hohmann-opportunity";
import type { Vector3 } from "../orbital/vector";

export interface CalculationExperienceResult {
  transfers: TransferOptionsResult;
  hohmann: HohmannOpportunityResult;
  departurePositionsEclipticKm: Record<CelestialBodyId, Vector3>;
  arrivalPositionEclipticKm: Vector3 | null;
}

export interface CalculateRequest {
  type: "calculate";
  requestId: string;
  input: TransferSearchInput;
  includeLowDeltaV: boolean;
}

export interface BestDayRequest {
  type: "best-day";
  requestId: string;
  input: TransferSearchInput;
}

export interface CancelRequest {
  type: "cancel";
  requestId: string;
  targetRequestId: string;
}

export type CalculationWorkerRequest = CalculateRequest | BestDayRequest | CancelRequest;

export type CalculationWorkerResponse =
  | { type: "loading"; requestId: string }
  | { type: "progress"; requestId: string; completed: number; total: number }
  | { type: "calculation-result"; requestId: string; result: CalculationExperienceResult }
  | { type: "best-day-result"; requestId: string; result: BestDaySearchResult }
  | { type: "cancelled"; requestId: string }
  | { type: "error"; requestId: string; code: string; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isCalculationWorkerRequest(value: unknown): value is CalculationWorkerRequest {
  if (!isRecord(value) || typeof value.requestId !== "string") return false;
  if (value.type === "cancel") return typeof value.targetRequestId === "string";
  if (value.type === "calculate") {
    return isRecord(value.input) && typeof value.includeLowDeltaV === "boolean";
  }
  return value.type === "best-day" && isRecord(value.input);
}
