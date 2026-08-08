// Zero-revolution subset of Izzo (2015), ported from the MIT-licensed
// poliastro 0.17.0 implementation. See THIRD_PARTY_NOTICES.md.
import { SUN_GM_KM3_S2 } from "./constants";
import { TransferFailure } from "./failures";
import {
  assertFiniteVector,
  cross,
  norm,
  scale,
  subtract,
  unit,
  type Vector3,
} from "./vector";

export interface LambertSolution {
  departureVelocityKmS: Vector3;
  arrivalVelocityKmS: Vector3;
  transferAngleRadians: number;
  transferAngleClass: "short" | "long";
  iterations: number;
}

function yAt(x: number, lambda: number): number {
  return Math.sqrt(1 - lambda ** 2 * (1 - x ** 2));
}

function psiAt(x: number, y: number, lambda: number): number {
  if (x >= -1 && x < 1) {
    return Math.acos(Math.max(-1, Math.min(1, x * y + lambda * (1 - x ** 2))));
  }
  if (x > 1) return Math.asinh((y - x * lambda) * Math.sqrt(x ** 2 - 1));
  return 0;
}

function hypergeometric(value: number): number {
  if (value >= 1) return Infinity;
  let result = 1;
  let term = 1;
  for (let index = 0; index < 10_000; index += 1) {
    term *= ((3 + index) * (1 + index) / (2.5 + index)) * value / (index + 1);
    const next = result + term;
    if (next === result) return result;
    result = next;
  }
  throw new TransferFailure("non-convergence", "Lambert hypergeometric series did not converge");
}

function timeEquation(x: number, y: number, target: number, lambda: number): number {
  let computed: number;
  if (Math.sqrt(0.6) < x && x < Math.sqrt(1.4)) {
    const eta = y - lambda * x;
    const s1 = (1 - lambda - x * eta) / 2;
    computed = (eta ** 3 * (4 / 3) * hypergeometric(s1) + 4 * lambda * eta) / 2;
  } else {
    const psi = psiAt(x, y, lambda);
    computed = (psi / Math.sqrt(Math.abs(1 - x ** 2)) - x + lambda * y) / (1 - x ** 2);
  }
  return computed - target;
}

function initialGuess(target: number, lambda: number): number {
  const t0 = Math.acos(lambda) + lambda * Math.sqrt(1 - lambda ** 2);
  const t1 = 2 * (1 - lambda ** 3) / 3;
  if (target >= t0) return (t0 / target) ** (2 / 3) - 1;
  if (target < t1) return 2.5 * (t1 / target) * ((t1 - target) / (1 - lambda ** 5)) + 1;
  return Math.exp(Math.log(2) * Math.log(target / t0) / Math.log(t1 / t0)) - 1;
}

function solveX(initial: number, target: number, lambda: number): { x: number; iterations: number } {
  let previous = initial;
  for (let iteration = 1; iteration <= 35; iteration += 1) {
    const y = yAt(previous, lambda);
    const value = timeEquation(previous, y, target, lambda);
    const computedTime = value + target;
    const denominator = 1 - previous ** 2;
    const first = (3 * computedTime * previous - 2 + 2 * lambda ** 3 * previous / y) / denominator;
    const second = (3 * computedTime + 5 * previous * first + 2 * (1 - lambda ** 2) * lambda ** 3 / y ** 3) / denominator;
    const third = (7 * previous * second + 8 * first - 6 * (1 - lambda ** 2) * lambda ** 5 * previous / y ** 5) / denominator;
    const current = previous - value * (
      (first ** 2 - value * second / 2)
      / (first * (first ** 2 - value * second) + third * value ** 2 / 6)
    );
    if (!Number.isFinite(current)) {
      throw new TransferFailure("non-convergence", "Lambert iteration produced a non-finite value");
    }
    if (Math.abs(current - previous) < 1e-7 * Math.abs(previous) + 1e-5) {
      return { x: current, iterations: iteration };
    }
    previous = current;
  }
  throw new TransferFailure("non-convergence", "Lambert solver did not converge");
}

export function solveLambertIzzo(
  departurePositionKm: Vector3,
  arrivalPositionKm: Vector3,
  flightTimeSeconds: number,
  gmKm3S2 = SUN_GM_KM3_S2,
): LambertSolution {
  assertFiniteVector(departurePositionKm, "Departure position");
  assertFiniteVector(arrivalPositionKm, "Arrival position");
  if (!(flightTimeSeconds > 0) || !(gmKm3S2 > 0) || !Number.isFinite(flightTimeSeconds + gmKm3S2)) {
    throw new TransferFailure("invalid-input", "Flight time and central GM must be positive finite values");
  }
  const chord = subtract(arrivalPositionKm, departurePositionKm);
  const chordNorm = norm(chord);
  const departureRadius = norm(departurePositionKm);
  const arrivalRadius = norm(arrivalPositionKm);
  const semiperimeter = (departureRadius + arrivalRadius + chordNorm) / 2;
  if (!(chordNorm > 0) || !(departureRadius > 0) || !(arrivalRadius > 0)) {
    throw new TransferFailure("collinear-geometry", "Lambert endpoints must be distinct and non-zero");
  }
  const radialDeparture = unit(departurePositionKm);
  const radialArrival = unit(arrivalPositionKm);
  const rawAngular = cross(radialDeparture, radialArrival);
  const angularNorm = norm(rawAngular);
  if (!(angularNorm > 1e-14)) {
    throw new TransferFailure("collinear-geometry", "Lambert endpoint geometry is collinear");
  }
  const angular = scale(rawAngular, 1 / angularNorm);
  let lambda = Math.sqrt(1 - Math.min(1, chordNorm / semiperimeter));
  let tangentDeparture: Vector3;
  let tangentArrival: Vector3;
  if (angular[2] < 0) {
    lambda = -lambda;
    tangentDeparture = cross(radialDeparture, angular);
    tangentArrival = cross(radialArrival, angular);
  } else {
    tangentDeparture = cross(angular, radialDeparture);
    tangentArrival = cross(angular, radialArrival);
  }
  const targetTime = Math.sqrt(2 * gmKm3S2 / semiperimeter ** 3) * flightTimeSeconds;
  const solved = solveX(initialGuess(targetTime, lambda), targetTime, lambda);
  const y = yAt(solved.x, lambda);
  const gamma = Math.sqrt(gmKm3S2 * semiperimeter / 2);
  const rho = (departureRadius - arrivalRadius) / chordNorm;
  const sigma = Math.sqrt(1 - rho ** 2);
  const radialVelocityDeparture = gamma * ((lambda * y - solved.x) - rho * (lambda * y + solved.x)) / departureRadius;
  const radialVelocityArrival = -gamma * ((lambda * y - solved.x) + rho * (lambda * y + solved.x)) / arrivalRadius;
  const tangentVelocityDeparture = gamma * sigma * (y + lambda * solved.x) / departureRadius;
  const tangentVelocityArrival = gamma * sigma * (y + lambda * solved.x) / arrivalRadius;
  const departureVelocityKmS: Vector3 = [
    radialVelocityDeparture * radialDeparture[0] + tangentVelocityDeparture * tangentDeparture[0],
    radialVelocityDeparture * radialDeparture[1] + tangentVelocityDeparture * tangentDeparture[1],
    radialVelocityDeparture * radialDeparture[2] + tangentVelocityDeparture * tangentDeparture[2],
  ];
  const arrivalVelocityKmS: Vector3 = [
    radialVelocityArrival * radialArrival[0] + tangentVelocityArrival * tangentArrival[0],
    radialVelocityArrival * radialArrival[1] + tangentVelocityArrival * tangentArrival[1],
    radialVelocityArrival * radialArrival[2] + tangentVelocityArrival * tangentArrival[2],
  ];
  assertFiniteVector(departureVelocityKmS, "Lambert departure velocity");
  assertFiniteVector(arrivalVelocityKmS, "Lambert arrival velocity");
  const cosine = Math.max(-1, Math.min(1, dotUnit(radialDeparture, radialArrival)));
  const baseAngle = Math.acos(cosine);
  const transferAngleRadians = rawAngular[2] >= 0 ? baseAngle : 2 * Math.PI - baseAngle;
  return {
    departureVelocityKmS,
    arrivalVelocityKmS,
    transferAngleRadians,
    transferAngleClass: transferAngleRadians <= Math.PI ? "short" : "long",
    iterations: solved.iterations,
  };
}

function dotUnit(a: Vector3, b: Vector3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
