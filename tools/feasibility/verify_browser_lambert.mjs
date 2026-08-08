import { readFileSync } from "node:fs";
import {
  lambertIzzo,
  lambertVallado,
  minimumTransferArcRadius,
  SECONDS_PER_DAY,
} from "./browser-worker-benchmark/benchmark-core.mjs";

const fixture = JSON.parse(readFileSync("tests/fixtures/phase-0-fixed-transfers.json", "utf8"));
let maximumDepartureErrorKmS = 0;
let maximumArrivalErrorKmS = 0;
let worstCase = null;
const failures = [];
let maximumArcRadiusDifferenceKm = 0;
for (const reference of fixture.cases) {
  let solution;
  try {
    solution = lambertIzzo(
      reference.departureState.positionKm,
      reference.arrivalState.positionKm,
      reference.durationDays * SECONDS_PER_DAY,
    );
  } catch (error) {
    failures.push({ id: reference.id, reason: error.message });
    continue;
  }
  const departureError = Math.hypot(
    ...solution.v1.map((value, index) => value - reference.transferVelocity.departureKmS[index]),
  );
  const arrivalError = Math.hypot(
    ...solution.v2.map((value, index) => value - reference.transferVelocity.arrivalKmS[index]),
  );
  if (Math.max(departureError, arrivalError) > Math.max(maximumDepartureErrorKmS, maximumArrivalErrorKmS)) {
    worstCase = reference.id;
  }
  maximumDepartureErrorKmS = Math.max(maximumDepartureErrorKmS, departureError);
  maximumArrivalErrorKmS = Math.max(maximumArrivalErrorKmS, arrivalError);
  maximumArcRadiusDifferenceKm = Math.max(
    maximumArcRadiusDifferenceKm,
    Math.abs(minimumTransferArcRadius(
      reference.departureState.positionKm,
      solution.v1,
      reference.arrivalState.positionKm,
    ) - reference.minimumTransferArcRadiusKm),
  );
}
const valladoFailures = [];
for (const reference of fixture.cases) {
  try {
    lambertVallado(
      reference.departureState.positionKm,
      reference.arrivalState.positionKm,
      reference.durationDays * SECONDS_PER_DAY,
    );
  } catch (error) {
    valladoFailures.push({ id: reference.id, reason: error.message });
  }
}
console.log(JSON.stringify({
  solver: "zero-revolution Izzo 2015 browser port",
  caseCount: fixture.cases.length,
  maximumDepartureErrorKmS,
  maximumArrivalErrorKmS,
  worstCase,
  failures,
  maximumArcRadiusDifferenceKm,
  disqualifiedValladoFailureCount: valladoFailures.length,
  disqualifiedValladoFailures: valladoFailures,
}, null, 2));
if (
  failures.length
  || Math.max(maximumDepartureErrorKmS, maximumArrivalErrorKmS) > 1e-4
  || maximumArcRadiusDifferenceKm > 1
) {
  process.exitCode = 1;
}
