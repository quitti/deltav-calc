// Phase 0 browser benchmark primitives. The universal-variable formulation
// follows Vallado's published method and is cross-checked against the
// independently generated Gooding/Izzo fixtures before timing is accepted.

export const SUN_GM = 132712440041.253311;
export const SECONDS_PER_DAY = 86400;
export const REFERENCE_RADIUS = 100000;
export const SOLAR_RADIUS = 695700;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const subtract = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, value) => [a[0] * value, a[1] * value, a[2] * value];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

function stumpff2(psi) {
  if (psi > 1) return (1 - Math.cos(Math.sqrt(psi))) / psi;
  if (psi < -1) return (Math.cosh(Math.sqrt(-psi)) - 1) / -psi;
  let result = 0.5;
  let term = result;
  for (let k = 0; k < 64; k += 1) {
    term *= -psi / ((2 * k + 3) * (2 * k + 4));
    const next = result + term;
    if (next === result) break;
    result = next;
  }
  return result;
}

function stumpff3(psi) {
  if (psi > 1) {
    const root = Math.sqrt(psi);
    return (root - Math.sin(root)) / (psi * root);
  }
  if (psi < -1) {
    const root = Math.sqrt(-psi);
    return (Math.sinh(root) - root) / (-psi * root);
  }
  let result = 1 / 6;
  let term = result;
  for (let k = 0; k < 64; k += 1) {
    term *= -psi / ((2 * k + 4) * (2 * k + 5));
    const next = result + term;
    if (next === result) break;
    result = next;
  }
  return result;
}

export function lambertVallado(r1, r2, tof, relativeTolerance = 1e-7) {
  const r1Norm = norm(r1);
  const r2Norm = norm(r2);
  const cosine = Math.max(-1, Math.min(1, dot(r1, r2) / (r1Norm * r2Norm)));
  const theta0 = Math.acos(cosine);
  const normal = cross(r1, r2);
  const theta = normal[2] > 0 ? theta0 : 2 * Math.PI - theta0;
  const direction = theta < Math.PI ? 1 : -1;
  const A = direction * Math.sqrt(r1Norm * r2Norm * (1 + Math.cos(theta)));
  if (!Number.isFinite(A) || A === 0) throw new Error("collinear-lambert-geometry");

  let psi = 0;
  let low = -4 * Math.PI ** 2;
  let high = 4 * Math.PI ** 2;
  let y = 0;
  let iterations = 0;
  for (iterations = 1; iterations <= 200; iterations += 1) {
    let c2 = stumpff2(psi);
    let c3 = stumpff3(psi);
    y = r1Norm + r2Norm + A * (psi * c3 - 1) / Math.sqrt(c2);
    if (A > 0) {
      let guard = 0;
      while (y < 0 && guard < 120) {
        low = psi;
        psi = 0.8 * (1 / c3) * (1 - (r1Norm * r2Norm * Math.sqrt(c2)) / A);
        c2 = stumpff2(psi);
        c3 = stumpff3(psi);
        y = r1Norm + r2Norm + A * (psi * c3 - 1) / Math.sqrt(c2);
        guard += 1;
      }
    }
    if (!(y >= 0) || !Number.isFinite(y)) throw new Error("invalid-lambert-y");
    const x = Math.sqrt(y / c2);
    const estimated = (x ** 3 * c3 + A * Math.sqrt(y)) / Math.sqrt(SUN_GM);
    if (Math.abs((estimated - tof) / tof) < relativeTolerance) break;
    if (estimated <= tof) low = psi;
    else high = psi;
    psi = (high + low) / 2;
  }
  if (iterations > 200) throw new Error("lambert-non-convergence");
  const f = 1 - y / r1Norm;
  const g = A * Math.sqrt(y / SUN_GM);
  const gdot = 1 - y / r2Norm;
  return {
    v1: scale(subtract(r2, scale(r1, f)), 1 / g),
    v2: scale(subtract(scale(r2, gdot), r1), 1 / g),
    iterations,
  };
}

// Zero-revolution subset of Izzo 2015, adapted for this feasibility benchmark
// from LambertHub 1.0.0 (Apache-2.0), which credits the poliastro team.
function izzoY(x, ll) {
  return Math.sqrt(1 - ll ** 2 * (1 - x ** 2));
}

function izzoPsi(x, y, ll) {
  if (x >= -1 && x < 1) {
    return Math.acos(Math.max(-1, Math.min(1, x * y + ll * (1 - x ** 2))));
  }
  if (x > 1) return Math.asinh((y - x * ll) * Math.sqrt(x ** 2 - 1));
  return 0;
}

function hyp2f1b(value) {
  if (value >= 1) return Infinity;
  let result = 1;
  let term = 1;
  for (let index = 0; index < 10000; index += 1) {
    term *= ((3 + index) * (1 + index) / (2.5 + index)) * value / (index + 1);
    const next = result + term;
    if (next === result) return result;
    result = next;
  }
  throw new Error("hypergeometric-non-convergence");
}

function izzoTofEquation(x, y, targetT, ll) {
  let computed;
  if (Math.sqrt(0.6) < x && x < Math.sqrt(1.4)) {
    const eta = y - ll * x;
    const s1 = (1 - ll - x * eta) / 2;
    computed = (eta ** 3 * (4 / 3) * hyp2f1b(s1) + 4 * ll * eta) / 2;
  } else {
    const psi = izzoPsi(x, y, ll);
    computed = (psi / Math.sqrt(Math.abs(1 - x ** 2)) - x + ll * y) / (1 - x ** 2);
  }
  return computed - targetT;
}

function izzoInitialGuess(targetT, ll) {
  const t0 = Math.acos(ll) + ll * Math.sqrt(1 - ll ** 2);
  const t1 = 2 * (1 - ll ** 3) / 3;
  if (targetT >= t0) return (t0 / targetT) ** (2 / 3) - 1;
  if (targetT < t1) return 2.5 * (t1 / targetT) * ((t1 - targetT) / (1 - ll ** 5)) + 1;
  return Math.exp(Math.log(2) * Math.log(targetT / t0) / Math.log(t1 / t0)) - 1;
}

function izzoHouseholder(initial, targetT, ll) {
  let previous = initial;
  for (let iteration = 1; iteration <= 35; iteration += 1) {
    const y = izzoY(previous, ll);
    const value = izzoTofEquation(previous, y, targetT, ll);
    const T = value + targetT;
    const denominator = 1 - previous ** 2;
    const first = (3 * T * previous - 2 + 2 * ll ** 3 * previous / y) / denominator;
    const second = (
      3 * T + 5 * previous * first + 2 * (1 - ll ** 2) * ll ** 3 / y ** 3
    ) / denominator;
    const third = (
      7 * previous * second + 8 * first - 6 * (1 - ll ** 2) * ll ** 5 * previous / y ** 5
    ) / denominator;
    const current = previous - value * (
      (first ** 2 - value * second / 2)
      / (first * (first ** 2 - value * second) + third * value ** 2 / 6)
    );
    if (Math.abs(current - previous) < 1e-7 * Math.abs(previous) + 1e-5) {
      return { x: current, iterations: iteration };
    }
    previous = current;
  }
  throw new Error("izzo-non-convergence");
}

export function lambertIzzo(r1, r2, tof) {
  const chord = subtract(r2, r1);
  const chordNorm = norm(chord);
  const r1Norm = norm(r1);
  const r2Norm = norm(r2);
  const semiperimeter = (r1Norm + r2Norm + chordNorm) / 2;
  const radial1 = scale(r1, 1 / r1Norm);
  const radial2 = scale(r2, 1 / r2Norm);
  let angular = cross(radial1, radial2);
  angular = scale(angular, 1 / norm(angular));
  let ll = Math.sqrt(1 - Math.min(1, chordNorm / semiperimeter));
  let tangent1;
  let tangent2;
  if (angular[2] < 0) {
    ll = -ll;
    tangent1 = cross(radial1, angular);
    tangent2 = cross(radial2, angular);
  } else {
    tangent1 = cross(angular, radial1);
    tangent2 = cross(angular, radial2);
  }
  const targetT = Math.sqrt(2 * SUN_GM / semiperimeter ** 3) * tof;
  const solved = izzoHouseholder(izzoInitialGuess(targetT, ll), targetT, ll);
  const y = izzoY(solved.x, ll);
  const gamma = Math.sqrt(SUN_GM * semiperimeter / 2);
  const rho = (r1Norm - r2Norm) / chordNorm;
  const sigma = Math.sqrt(1 - rho ** 2);
  const radialVelocity1 = gamma * ((ll * y - solved.x) - rho * (ll * y + solved.x)) / r1Norm;
  const radialVelocity2 = -gamma * ((ll * y - solved.x) + rho * (ll * y + solved.x)) / r2Norm;
  const tangentVelocity1 = gamma * sigma * (y + ll * solved.x) / r1Norm;
  const tangentVelocity2 = gamma * sigma * (y + ll * solved.x) / r2Norm;
  return {
    v1: radial1.map((value, index) => radialVelocity1 * value + tangentVelocity1 * tangent1[index]),
    v2: radial2.map((value, index) => radialVelocity2 * value + tangentVelocity2 * tangent2[index]),
    iterations: solved.iterations,
  };
}

const MAGIC = "DVEPH001";

export function parseCandidate(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  if (new TextDecoder("ascii").decode(bytes.subarray(0, 8)) !== MAGIC) {
    throw new Error("unexpected-ephemeris-magic");
  }
  const view = new DataView(arrayBuffer);
  const headerLength = view.getUint32(8, true);
  const headerEnd = 12 + headerLength;
  const header = JSON.parse(new TextDecoder().decode(bytes.subarray(12, headerEnd)));
  const payloadOffset = Math.ceil(headerEnd / 8) * 8;
  const bodyData = new Map();
  for (const body of header.bodies) {
    bodyData.set(body.target, {
      leading: new Float64Array(arrayBuffer, payloadOffset + body.leadingOffsetBytes, body.leadingCount),
      remaining: new Float32Array(arrayBuffer, payloadOffset + body.remainingOffsetBytes, body.remainingCount),
    });
  }
  return { header, bodyData };
}

function evaluateAxis(c0, c1, c2, remaining, offset, degree, x, halfSpan) {
  const t2 = 2 * x * x - 1;
  let position = c0 + c1 * x + c2 * t2;
  let derivative = c1 + 4 * c2 * x;
  let tPrevious = x;
  let tCurrent = t2;
  let uPrevious = 2 * x;
  let uCurrent = 4 * x * x - 1;
  for (let order = 3; order <= degree; order += 1) {
    const coefficient = remaining[offset + order - 3];
    const tNext = 2 * x * tCurrent - tPrevious;
    position += coefficient * tNext;
    derivative += order * coefficient * uCurrent;
    const uNext = 2 * x * uCurrent - uPrevious;
    tPrevious = tCurrent;
    tCurrent = tNext;
    uPrevious = uCurrent;
    uCurrent = uNext;
  }
  return [position, derivative / halfSpan];
}

function barycentricStateAt(parsed, body, epoch) {
  const relative = Math.min(
    parsed.header.endEtSeconds - parsed.header.startEtSeconds,
    Math.max(0, epoch - parsed.header.startEtSeconds),
  );
  const segmentIndex = Math.min(
    body.segmentCount - 1,
    Math.floor(relative / body.segmentSpanSeconds),
  );
  const segmentStart = parsed.header.startEtSeconds + segmentIndex * body.segmentSpanSeconds;
  const halfSpan = body.segmentSpanSeconds / 2;
  const x = (epoch - (segmentStart + halfSpan)) / halfSpan;
  const stride = body.degree - 2;
  const data = parsed.bodyData.get(body.target);
  const leadingBase = segmentIndex * 9;
  const remainingBase = segmentIndex * 3 * stride;
  const state = new Float64Array(6);
  for (let axis = 0; axis < 3; axis += 1) {
    const result = evaluateAxis(
      data.leading[leadingBase + axis * 3],
      data.leading[leadingBase + axis * 3 + 1],
      data.leading[leadingBase + axis * 3 + 2],
      data.remaining,
      remainingBase + axis * stride,
      body.degree,
      x,
      halfSpan,
    );
    state[axis] = result[0];
    state[axis + 3] = result[1];
  }
  return state;
}

export function stateAt(parsed, target, epoch) {
  const body = parsed.header.bodies.find((candidate) => candidate.target === target);
  const sun = parsed.header.bodies.find((candidate) => candidate.target === 10);
  if (!body || !sun) throw new Error("missing-ephemeris-body");
  const result = barycentricStateAt(parsed, body, epoch);
  const sunState = barycentricStateAt(parsed, sun, epoch);
  for (let component = 0; component < 6; component += 1) result[component] -= sunState[component];
  return result;
}

const positiveAngle = (angle) => ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

export function minimumTransferArcRadius(r1, v1, r2) {
  const r1Norm = norm(r1);
  const r2Norm = norm(r2);
  const h = cross(r1, v1);
  const hNorm = norm(h);
  const eccentricity = subtract(scale(cross(v1, h), 1 / SUN_GM), scale(r1, 1 / r1Norm));
  const eccentricityNorm = norm(eccentricity);
  if (eccentricityNorm < 1e-12) return Math.min(r1Norm, r2Norm);
  const perihelion = hNorm ** 2 / SUN_GM / (1 + eccentricityNorm);

  const trueAnomaly = (r) => positiveAngle(Math.atan2(
    dot(cross(eccentricity, r), h) / (eccentricityNorm * norm(r) * hNorm),
    dot(eccentricity, r) / (eccentricityNorm * norm(r)),
  ));
  const start = trueAnomaly(r1);
  const end = trueAnomaly(r2);
  const flownAngle = positiveAngle(end - start);
  const angleToPerihelion = positiveAngle(-start);
  return angleToPerihelion <= flownAngle + 1e-10
    ? perihelion
    : Math.min(r1Norm, r2Norm);
}

function endpointBurn(r, bodyVelocity, transferVelocity, gm, planeChange) {
  const vInfinity = subtract(transferVelocity, bodyVelocity);
  let speed = norm(vInfinity);
  if (!planeChange) {
    const normal = cross(r, bodyVelocity);
    const normalNorm = norm(normal);
    const unit = scale(normal, 1 / normalNorm);
    const projected = subtract(vInfinity, scale(unit, dot(vInfinity, unit)));
    speed = norm(projected);
  }
  return Math.sqrt(speed ** 2 + 2 * gm / REFERENCE_RADIUS) - Math.sqrt(gm / REFERENCE_RADIUS);
}

export function transferObjective(parsed, input, durationDays) {
  const arrivalEpoch = input.departureEt + durationDays * SECONDS_PER_DAY;
  const departureState = stateAt(parsed, input.departureTarget, input.departureEt);
  const arrivalState = stateAt(parsed, input.arrivalTarget, arrivalEpoch);
  const solution = lambertIzzo(
    Array.from(departureState.subarray(0, 3)),
    Array.from(arrivalState.subarray(0, 3)),
    durationDays * SECONDS_PER_DAY,
  );
  if (minimumTransferArcRadius(
    Array.from(departureState.subarray(0, 3)),
    solution.v1,
    Array.from(arrivalState.subarray(0, 3)),
  ) <= SOLAR_RADIUS) {
    throw new Error("solar-intersection");
  }
  return endpointBurn(
    Array.from(departureState.subarray(0, 3)),
    Array.from(departureState.subarray(3)),
    solution.v1,
    input.departureGm,
    input.planeChange,
  ) + endpointBurn(
    Array.from(arrivalState.subarray(0, 3)),
    Array.from(arrivalState.subarray(3)),
    solution.v2,
    input.arrivalGm,
    input.planeChange,
  );
}

export function durationSearch(parsed, input, horizonDays) {
  const grid = Array.from({ length: Math.floor(horizonDays) }, (_, index) => index + 1);
  if (!Number.isInteger(horizonDays)) grid.push(horizonDays);
  const cache = new Map();
  let failures = 0;
  const rejectionReasons = {};
  const evaluate = (durationDays) => {
    const key = durationDays.toFixed(12);
    if (cache.has(key)) return cache.get(key);
    try {
      const result = { durationDays, objectiveKmS: transferObjective(parsed, input, durationDays) };
      cache.set(key, result);
      return result;
    } catch (error) {
      failures += 1;
      const reason = error instanceof Error ? error.message : String(error);
      rejectionReasons[reason] = (rejectionReasons[reason] ?? 0) + 1;
      cache.set(key, null);
      return null;
    }
  };
  const coarse = grid.map(evaluate);
  const seeds = new Set();
  if (coarse[0]) seeds.add(0);
  if (coarse.at(-1)) seeds.add(coarse.length - 1);
  for (let index = 1; index < coarse.length - 1; index += 1) {
    const current = coarse[index];
    if (!current) continue;
    const left = coarse[index - 1];
    const right = coarse[index + 1];
    if (
      (!left || current.objectiveKmS <= left.objectiveKmS)
      && (!right || current.objectiveKmS <= right.objectiveKmS)
    ) seeds.add(index);
  }
  const candidates = coarse.filter(Boolean);
  const ratio = (Math.sqrt(5) - 1) / 2;
  for (const index of seeds) {
    let left = grid[Math.max(0, index - 1)];
    let right = grid[Math.min(grid.length - 1, index + 1)];
    if (left === right) continue;
    let c = right - ratio * (right - left);
    let d = left + ratio * (right - left);
    let fc = evaluate(c);
    let fd = evaluate(d);
    while (right - left > 1 / SECONDS_PER_DAY) {
      const cValue = fc?.objectiveKmS ?? Infinity;
      const dValue = fd?.objectiveKmS ?? Infinity;
      if (cValue < dValue) {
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
    if (fc) candidates.push(fc);
    if (fd) candidates.push(fd);
  }
  let best = null;
  for (const candidate of candidates) {
    if (
      !best
      || candidate.objectiveKmS < best.objectiveKmS - 1e-9
      || (
        Math.abs(candidate.objectiveKmS - best.objectiveKmS) <= 1e-9
        && candidate.durationDays < best.durationDays
      )
    ) best = candidate;
  }
  return {
    best,
    failures,
    rejectionReasons,
    evaluations: cache.size,
    coarseEvaluations: grid.length,
    refinementSeedCount: seeds.size,
  };
}
