import { NOMINAL_SOLAR_RADIUS_KM, SUN_GM_KM3_S2 } from "./constants";
import { TransferFailure } from "./failures";
import { cross, dot, norm, scale, subtract, type Vector3 } from "./vector";

function positiveAngle(angle: number): number {
  return ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
}

export function minimumTransferArcRadiusKm(
  departurePositionKm: Vector3,
  departureVelocityKmS: Vector3,
  arrivalPositionKm: Vector3,
  gmKm3S2 = SUN_GM_KM3_S2,
): number {
  const departureRadius = norm(departurePositionKm);
  const arrivalRadius = norm(arrivalPositionKm);
  const angularMomentum = cross(departurePositionKm, departureVelocityKmS);
  const angularMomentumNorm = norm(angularMomentum);
  const eccentricity = subtract(
    scale(cross(departureVelocityKmS, angularMomentum), 1 / gmKm3S2),
    scale(departurePositionKm, 1 / departureRadius),
  );
  const eccentricityNorm = norm(eccentricity);
  if (!Number.isFinite(eccentricityNorm + angularMomentumNorm)) {
    throw new TransferFailure("invalid-input", "Transfer conic is not finite");
  }
  if (eccentricityNorm < 1e-12) return Math.min(departureRadius, arrivalRadius);
  const perihelion = angularMomentumNorm ** 2 / gmKm3S2 / (1 + eccentricityNorm);
  const trueAnomaly = (position: Vector3): number =>
    positiveAngle(
      Math.atan2(
        dot(cross(eccentricity, position), angularMomentum)
          / (eccentricityNorm * norm(position) * angularMomentumNorm),
        dot(eccentricity, position) / (eccentricityNorm * norm(position)),
      ),
    );
  const start = trueAnomaly(departurePositionKm);
  const end = trueAnomaly(arrivalPositionKm);
  const flownAngle = positiveAngle(end - start);
  const angleToPerihelion = positiveAngle(-start);
  return angleToPerihelion <= flownAngle + 1e-10
    ? perihelion
    : Math.min(departureRadius, arrivalRadius);
}

export function assertSolarClearance(minimumRadiusKm: number): void {
  if (!(minimumRadiusKm > NOMINAL_SOLAR_RADIUS_KM)) {
    throw new TransferFailure(
      "solar-intersection",
      "The flown transfer arc intersects the nominal solar radius",
    );
  }
}
