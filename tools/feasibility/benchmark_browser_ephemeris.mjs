import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { readFileSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { createHash } from "node:crypto";

const MAGIC = "DVEPH001";

function parseCandidate(raw) {
  if (raw.subarray(0, 8).toString("ascii") !== MAGIC) {
    throw new Error("Unexpected ephemeris magic");
  }
  const headerLength = raw.readUInt32LE(8);
  const headerEnd = 12 + headerLength;
  const header = JSON.parse(raw.subarray(12, headerEnd).toString("utf8"));
  const payloadOffset = Math.ceil(headerEnd / 8) * 8;
  const arrayBuffer = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const bodyData = new Map();
  let coefficientBytes = 0;
  for (const body of header.bodies) {
    const leading = new Float64Array(
      arrayBuffer,
      payloadOffset + body.leadingOffsetBytes,
      body.leadingCount,
    );
    const remaining = new Float32Array(
      arrayBuffer,
      payloadOffset + body.remainingOffsetBytes,
      body.remainingCount,
    );
    coefficientBytes += leading.byteLength + remaining.byteLength;
    bodyData.set(body.target, { leading, remaining });
  }
  return { header, bodyData, coefficientBytes, payloadOffset };
}

function evaluateAxis(c0, c1, c2, remaining, offset, degree, x, halfSpanSeconds) {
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
  return [position, derivative / halfSpanSeconds];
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
  const remainingAxisStride = body.degree - 2;
  const bodyData = parsed.bodyData.get(body.target);
  const leadingBase = segmentIndex * 9;
  const remainingBase = segmentIndex * 3 * remainingAxisStride;
  const state = new Float64Array(6);
  for (let axis = 0; axis < 3; axis += 1) {
    const [position, velocity] = evaluateAxis(
      bodyData.leading[leadingBase + axis * 3],
      bodyData.leading[leadingBase + axis * 3 + 1],
      bodyData.leading[leadingBase + axis * 3 + 2],
      bodyData.remaining,
      remainingBase + axis * remainingAxisStride,
      body.degree,
      x,
      halfSpan,
    );
    state[axis] = position;
    state[axis + 3] = velocity;
  }
  return state;
}

function stateAt(parsed, body, sun, epoch) {
  const targetState = barycentricStateAt(parsed, body, epoch);
  const sunState = barycentricStateAt(parsed, sun, epoch);
  for (let component = 0; component < targetState.length; component += 1) {
    targetState[component] -= sunState[component];
  }
  return targetState;
}

if (process.argv.length !== 3) {
  console.error("Usage: node benchmark_browser_ephemeris.mjs path/to/candidate.bin");
  process.exit(2);
}

const sourcePath = process.argv[2];
const raw = readFileSync(sourcePath);
const compressionStarted = performance.now();
const compressed = brotliCompressSync(raw, {
  params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
});
const compressionMs = performance.now() - compressionStarted;
writeFileSync(`${sourcePath}.br`, compressed);

const iterations = 7;
const decompressionTimes = [];
const parseTimes = [];
let parsed;
for (let index = 0; index < iterations; index += 1) {
  const decompressionStarted = performance.now();
  const decoded = brotliDecompressSync(compressed);
  decompressionTimes.push(performance.now() - decompressionStarted);
  const parseStarted = performance.now();
  parsed = parseCandidate(decoded);
  parseTimes.push(performance.now() - parseStarted);
}

let checksum = 0;
const lookupCount = 100_000;
const endpointBodies = parsed.header.bodies.filter((body) => body.target !== 10);
const sun = parsed.header.bodies.find((body) => body.target === 10);
if (!sun) throw new Error("Candidate does not contain the Sun barycentric segment");
const lookupStarted = performance.now();
for (let index = 0; index < lookupCount; index += 1) {
  const body = endpointBodies[index % endpointBodies.length];
  const fraction = ((index * 2654435761) >>> 0) / 0xffffffff;
  const epoch =
    parsed.header.startEtSeconds +
    fraction * (parsed.header.endEtSeconds - parsed.header.startEtSeconds);
  const state = stateAt(parsed, body, sun, epoch);
  checksum += state[0] + state[3];
}
const lookupMs = performance.now() - lookupStarted;

const sorted = (values) => [...values].sort((a, b) => a - b);
const median = (values) => sorted(values)[Math.floor(values.length / 2)];
const report = {
  node: process.version,
  rawBytes: raw.byteLength,
  brotliBytes: compressed.byteLength,
  compressionRatio: compressed.byteLength / raw.byteLength,
  compressionMs,
  decodedCoefficientBytes: parsed.coefficientBytes,
  headerBytes: parsed.payloadOffset,
  medianDecompressionMs: median(decompressionTimes),
  medianParseMs: median(parseTimes),
  lookupCount,
  totalLookupMs: lookupMs,
  microsecondsPerLookup: (lookupMs * 1000) / lookupCount,
  checksum,
  rawSha256: createHash("sha256").update(raw).digest("hex"),
  brotliSha256: createHash("sha256").update(compressed).digest("hex"),
};
console.log(JSON.stringify(report, null, 2));
