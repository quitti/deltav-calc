import { TRANSFER_MODEL_VERSION } from "./constants";
import { endpointBurn, type EndpointBurn, type PlaneMode } from "./endpoint-orbit";
import { solveLambertIzzo, type LambertSolution } from "./lambert";
import { assertSolarClearance, minimumTransferArcRadiusKm } from "./solar-clearance";
import type { Vector3 } from "./vector";

export interface EndpointState {
  positionKm: Vector3;
  velocityKmS: Vector3;
  gmKm3S2: number;
}

export interface FixedTransferInput {
  departure: EndpointState;
  arrival: EndpointState;
  departureEtSeconds: number;
  arrivalEtSeconds: number;
  planeMode: PlaneMode;
}

export interface FixedTransferResult {
  modelVersion: typeof TRANSFER_MODEL_VERSION;
  departureEtSeconds: number;
  arrivalEtSeconds: number;
  durationSeconds: number;
  totalDeltaVKmS: number;
  departureBurn: EndpointBurn;
  arrivalBurn: EndpointBurn;
  lambert: LambertSolution;
  minimumTransferArcRadiusKm: number;
}

export function calculateFixedTransfer(input: FixedTransferInput): FixedTransferResult {
  const durationSeconds = input.arrivalEtSeconds - input.departureEtSeconds;
  const lambert = solveLambertIzzo(
    input.departure.positionKm,
    input.arrival.positionKm,
    durationSeconds,
  );
  const minimumRadius = minimumTransferArcRadiusKm(
    input.departure.positionKm,
    lambert.departureVelocityKmS,
    input.arrival.positionKm,
  );
  assertSolarClearance(minimumRadius);
  const departureBurn = endpointBurn(
    input.departure.positionKm,
    input.departure.velocityKmS,
    lambert.departureVelocityKmS,
    input.departure.gmKm3S2,
    input.planeMode,
  );
  const arrivalBurn = endpointBurn(
    input.arrival.positionKm,
    input.arrival.velocityKmS,
    lambert.arrivalVelocityKmS,
    input.arrival.gmKm3S2,
    input.planeMode,
  );
  return {
    modelVersion: TRANSFER_MODEL_VERSION,
    departureEtSeconds: input.departureEtSeconds,
    arrivalEtSeconds: input.arrivalEtSeconds,
    durationSeconds,
    totalDeltaVKmS: departureBurn.burnKmS + arrivalBurn.burnKmS,
    departureBurn,
    arrivalBurn,
    lambert,
    minimumTransferArcRadiusKm: minimumRadius,
  };
}
