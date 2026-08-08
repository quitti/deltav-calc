import { REFERENCE_ORBIT_RADIUS_KM } from "./constants";
import { TransferFailure } from "./failures";
import { cross, dot, norm, scale, subtract, unit, type Vector3 } from "./vector";

export type PlaneMode = "plane-change-inclusive" | "best-case-alignment";

export interface EndpointBurn {
  radiusKm: number;
  gmKm3S2: number;
  circularSpeedKmS: number;
  vInfinityVectorKmS: Vector3;
  vInfinityKmS: number;
  normalComponentKmS: number;
  burnKmS: number;
  assumptionWarnings: readonly string[];
}

export function circularOrbitSpeedKmS(
  gmKm3S2: number,
  radiusKm = REFERENCE_ORBIT_RADIUS_KM,
): number {
  if (!(gmKm3S2 > 0) || !(radiusKm > 0) || !Number.isFinite(gmKm3S2 + radiusKm)) {
    throw new TransferFailure("invalid-input", "Orbit GM and radius must be positive finite values");
  }
  return Math.sqrt(gmKm3S2 / radiusKm);
}

export function endpointBurn(
  positionKm: Vector3,
  bodyVelocityKmS: Vector3,
  transferVelocityKmS: Vector3,
  gmKm3S2: number,
  planeMode: PlaneMode,
  radiusKm = REFERENCE_ORBIT_RADIUS_KM,
): EndpointBurn {
  const vInfinity = subtract(transferVelocityKmS, bodyVelocityKmS);
  const orbitalNormal = cross(positionKm, bodyVelocityKmS);
  let normal: Vector3;
  try {
    normal = unit(orbitalNormal);
  } catch (error) {
    throw new TransferFailure("invalid-input", "Endpoint orbital plane is undefined", { cause: error });
  }
  const normalComponentKmS = Math.abs(dot(vInfinity, normal));
  const effectiveVInfinity =
    planeMode === "best-case-alignment"
      ? norm(subtract(vInfinity, scale(normal, dot(vInfinity, normal))))
      : norm(vInfinity);
  const circularSpeed = circularOrbitSpeedKmS(gmKm3S2, radiusKm);
  const burnKmS = Math.sqrt(effectiveVInfinity ** 2 + 2 * gmKm3S2 / radiusKm) - circularSpeed;
  if (!Number.isFinite(burnKmS)) {
    throw new TransferFailure("invalid-input", "Endpoint burn is not finite");
  }
  return {
    radiusKm,
    gmKm3S2,
    circularSpeedKmS: circularSpeed,
    vInfinityVectorKmS: vInfinity,
    vInfinityKmS: effectiveVInfinity,
    normalComponentKmS,
    burnKmS,
    assumptionWarnings: [
      "Circular reference orbit centered on the selected system barycenter",
      planeMode === "best-case-alignment"
        ? "Best-case alignment omits out-of-plane hyperbolic excess velocity"
        : "Plane-change-inclusive burn uses the full hyperbolic excess velocity",
    ],
  };
}
