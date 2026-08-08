import {
  durationSearch,
  lambertIzzo,
  parseCandidate,
  SECONDS_PER_DAY,
  stateAt,
} from "./benchmark-core.mjs";

const inputs = {
  primary: {
    departureTarget: 3,
    arrivalTarget: 2,
    departureGm: 403503.235648,
    arrivalGm: 324858.592,
    departureEt: 887457600,
    planeChange: false,
    horizon: 720,
  },
  pluto: {
    departureTarget: 9,
    arrivalTarget: 2,
    departureGm: 975.5,
    arrivalGm: 324858.592,
    departureEt: 1276603200,
    planeChange: true,
    horizon: 32462.12079435965,
  },
};

const now = () => performance.now();

async function loadFixture(name) {
  const response = await fetch(`/fixtures/${name}`);
  if (!response.ok) throw new Error(`fixture-fetch-${response.status}`);
  return response.json();
}

function vectorError(actual, expected) {
  return Math.hypot(...actual.map((value, index) => value - expected[index]));
}

function runFixedValidation(parsed, fixture) {
  const reference = fixture.cases.find((item) => item.id === "earth-mars-contemporary");
  const departure = stateAt(parsed, 3, reference.departureEtSeconds);
  const arrival = stateAt(parsed, 4, reference.arrivalEtSeconds);
  const solution = lambertIzzo(
    Array.from(departure.subarray(0, 3)),
    Array.from(arrival.subarray(0, 3)),
    reference.durationDays * SECONDS_PER_DAY,
  );
  return {
    departurePositionErrorKm: vectorError(
      Array.from(departure.subarray(0, 3)),
      reference.departureState.positionKm,
    ),
    arrivalPositionErrorKm: vectorError(
      Array.from(arrival.subarray(0, 3)),
      reference.arrivalState.positionKm,
    ),
    departureLambertErrorKmS: vectorError(
      solution.v1,
      reference.transferVelocity.departureKmS,
    ),
    arrivalLambertErrorKmS: vectorError(
      solution.v2,
      reference.transferVelocity.arrivalKmS,
    ),
  };
}

function runManual(parsed, fixture) {
  const reference = fixture.cases.find((item) => item.id === "earth-mars-default-365");
  const startEt = reference.candidates[0].departureEtSeconds;
  let best = null;
  let evaluations = 0;
  let failures = 0;
  const rejectionReasons = {};
  for (let offset = 0; offset < 365; offset += 1) {
    const input = {
      departureTarget: 3,
      arrivalTarget: 4,
      departureGm: 403503.235648,
      arrivalGm: 42828.375816,
      departureEt: startEt + offset * SECONDS_PER_DAY,
      planeChange: true,
    };
    const result = durationSearch(parsed, input, 720);
    evaluations += result.evaluations;
    failures += result.failures;
    for (const [reason, count] of Object.entries(result.rejectionReasons)) {
      rejectionReasons[reason] = (rejectionReasons[reason] ?? 0) + count;
    }
    if (result.best && (!best || result.best.objectiveKmS < best.objectiveKmS)) {
      best = { offsetDays: offset, ...result.best };
    }
    if (offset % 25 === 0) postMessage({ type: "progress", completedDates: offset, totalDates: 365 });
  }
  return { best, evaluations, failures, rejectionReasons };
}

self.onmessage = async (event) => {
  if (event.data?.type !== "run") return;
  try {
    const totalStarted = now();
    const fetchStarted = now();
    const response = await fetch("/candidate.bin");
    if (!response.ok) throw new Error(`candidate-fetch-${response.status}`);
    const buffer = await response.arrayBuffer();
    const fetchAndBrotliDecodeMs = now() - fetchStarted;
    const parseStarted = now();
    const parsed = parseCandidate(buffer);
    const parseMs = now() - parseStarted;
    const fixedFixture = await loadFixture("phase-0-fixed-transfers.json");
    const validation = runFixedValidation(parsed, fixedFixture);
    const workload = event.data.workload;
    const runs = Math.max(1, Math.min(7, Number(event.data.runs) || 1));
    const manualFixture = workload === "manual"
      ? await loadFixture("phase-0-best-day-searches.json")
      : null;
    let workloadResult;
    const workloadSamplesMs = [];
    for (let run = 0; run < runs; run += 1) {
      const sampleStarted = now();
      if (workload === "smoke") {
        workloadResult = validation;
      } else if (workload === "primary") {
        workloadResult = durationSearch(parsed, inputs.primary, inputs.primary.horizon);
      } else if (workload === "pluto") {
        workloadResult = durationSearch(parsed, inputs.pluto, inputs.pluto.horizon);
      } else if (workload === "manual") {
        workloadResult = runManual(parsed, manualFixture);
      } else {
        throw new Error("unknown-workload");
      }
      workloadSamplesMs.push(now() - sampleStarted);
    }
    const sortedSamples = [...workloadSamplesMs].sort((a, b) => a - b);
    postMessage({
      type: "complete",
      report: {
        userAgent: navigator.userAgent,
        workload,
        decodedBytes: buffer.byteLength,
        fetchAndBrotliDecodeMs,
        parseMs,
        validation,
        workloadSamplesMs,
        medianWorkloadMs: sortedSamples[Math.floor(sortedSamples.length / 2)],
        totalMs: now() - totalStarted,
        workloadResult,
      },
    });
  } catch (error) {
    postMessage({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
