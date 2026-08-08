import {
  parseEphemerisRuntimeManifest,
  type EphemerisBodyId,
  type EphemerisBodyManifest,
  type EphemerisRuntimeManifest,
} from "./manifest";

const MAGIC = "DVEPH001";
const HEADER_PREFIX_BYTES = 12;

export class EphemerisFormatError extends Error {
  override name = "EphemerisFormatError";
}

export class EphemerisRangeError extends Error {
  override name = "EphemerisRangeError";
}

export type Vector3 = [number, number, number];

export interface StateVector {
  positionKm: Vector3;
  velocityKmS: Vector3;
}

interface BinaryBodyHeader {
  target: number;
  degree: number;
  segmentCount: number;
  segmentSpanSeconds: number;
  leadingOffsetBytes: number;
  leadingCount: number;
  remainingOffsetBytes: number;
  remainingCount: number;
}

interface BinaryHeader {
  format: string;
  source: string;
  sourceSha256: string;
  frame: string;
  center: string;
  timeScale: string;
  startEtSeconds: number;
  endEtSeconds: number;
  positionUnit: string;
  velocityUnit: string;
  coefficientEncoding: string;
  payloadSha256: string;
  bodies: BinaryBodyHeader[];
}

interface BodyData {
  manifest: EphemerisBodyManifest;
  leading: Float64Array;
  remaining: Float32Array;
}

export interface EphemerisReader {
  readonly manifest: EphemerisRuntimeManifest;
  stateAt(body: EphemerisBodyId, etSeconds: number): StateVector;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readBinaryHeader(buffer: ArrayBuffer): {
  header: BinaryHeader;
  payloadOffset: number;
} {
  if (buffer.byteLength < HEADER_PREFIX_BYTES) {
    throw new EphemerisFormatError("Ephemeris asset is shorter than its prefix");
  }
  const bytes = new Uint8Array(buffer);
  const magic = new TextDecoder("ascii").decode(bytes.subarray(0, 8));
  if (magic !== MAGIC) {
    throw new EphemerisFormatError("Unexpected ephemeris asset magic");
  }

  const headerLength = new DataView(buffer).getUint32(8, true);
  const headerEnd = HEADER_PREFIX_BYTES + headerLength;
  if (headerLength === 0 || headerEnd > buffer.byteLength) {
    throw new EphemerisFormatError("Ephemeris header length is outside the asset");
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(
      new TextDecoder().decode(bytes.subarray(HEADER_PREFIX_BYTES, headerEnd)),
    );
  } catch {
    throw new EphemerisFormatError("Ephemeris header is not valid JSON");
  }
  if (!isRecord(decoded) || !Array.isArray(decoded.bodies)) {
    throw new EphemerisFormatError("Ephemeris header has an invalid shape");
  }

  return {
    header: decoded as unknown as BinaryHeader,
    payloadOffset: Math.ceil(headerEnd / 8) * 8,
  };
}

function assertHeaderContract(
  header: BinaryHeader,
  manifest: EphemerisRuntimeManifest,
): void {
  if (
    header.format !== manifest.format ||
    header.source !== manifest.source.name ||
    header.sourceSha256 !== manifest.source.sha256 ||
    header.payloadSha256 !== manifest.asset.payloadSha256 ||
    header.frame !== manifest.frame.name ||
    header.center !== manifest.frame.center ||
    header.timeScale !== manifest.frame.timeScale ||
    header.positionUnit !== manifest.frame.positionUnit ||
    header.velocityUnit !== manifest.frame.velocityUnit ||
    header.startEtSeconds !== manifest.coverage.startEtSeconds ||
    header.endEtSeconds !== manifest.coverage.endEtSeconds
  ) {
    throw new EphemerisFormatError("Ephemeris header does not match its manifest");
  }
}

function assertInteger(value: number, label: string, minimum: number): void {
  if (!Number.isInteger(value) || value < minimum) {
    throw new EphemerisFormatError(`${label} is invalid`);
  }
}

function createBodyData(
  buffer: ArrayBuffer,
  payloadOffset: number,
  headerBodies: BinaryBodyHeader[],
  manifest: EphemerisRuntimeManifest,
): Map<EphemerisBodyId, BodyData> {
  if (headerBodies.length !== manifest.bodies.length) {
    throw new EphemerisFormatError("Ephemeris body count does not match manifest");
  }

  const data = new Map<EphemerisBodyId, BodyData>();
  for (const body of manifest.bodies) {
    const header = headerBodies.find((candidate) => candidate.target === body.targetId);
    if (header === undefined) {
      throw new EphemerisFormatError(`Missing binary body target ${body.targetId}`);
    }
    const expectedLeadingCount = body.segmentCount * 9;
    const expectedRemainingCount =
      body.segmentCount * 3 * (body.degree - 2);
    if (
      header.degree !== body.degree ||
      header.segmentCount !== body.segmentCount ||
      header.segmentSpanSeconds !== body.segmentSpanSeconds ||
      header.leadingOffsetBytes !== body.leadingOffsetBytes ||
      header.leadingCount !== body.leadingCount ||
      header.remainingOffsetBytes !== body.remainingOffsetBytes ||
      header.remainingCount !== body.remainingCount ||
      body.leadingCount !== expectedLeadingCount ||
      body.remainingCount !== expectedRemainingCount
    ) {
      throw new EphemerisFormatError(`Binary layout mismatch for ${body.id}`);
    }

    assertInteger(body.leadingOffsetBytes, `${body.id} leading offset`, 0);
    assertInteger(body.remainingOffsetBytes, `${body.id} remaining offset`, 0);
    const leadingByteOffset = payloadOffset + body.leadingOffsetBytes;
    const remainingByteOffset = payloadOffset + body.remainingOffsetBytes;
    const leadingByteEnd = leadingByteOffset + body.leadingCount * 8;
    const remainingByteEnd = remainingByteOffset + body.remainingCount * 4;
    if (
      leadingByteOffset % 8 !== 0 ||
      remainingByteOffset % 4 !== 0 ||
      leadingByteEnd > buffer.byteLength ||
      remainingByteEnd > buffer.byteLength
    ) {
      throw new EphemerisFormatError(`Binary coefficient bounds are invalid for ${body.id}`);
    }

    data.set(body.id, {
      manifest: body,
      leading: new Float64Array(buffer, leadingByteOffset, body.leadingCount),
      remaining: new Float32Array(
        buffer,
        remainingByteOffset,
        body.remainingCount,
      ),
    });
  }
  return data;
}

function evaluateAxis(
  c0: number,
  c1: number,
  c2: number,
  remaining: Float32Array,
  offset: number,
  degree: number,
  x: number,
  halfSpanSeconds: number,
): [number, number] {
  const t2 = 2 * x * x - 1;
  let position = c0 + c1 * x + c2 * t2;
  let derivative = c1 + 4 * c2 * x;
  let tPrevious = x;
  let tCurrent = t2;
  let uPrevious = 2 * x;
  let uCurrent = 4 * x * x - 1;

  for (let order = 3; order <= degree; order += 1) {
    const coefficient = remaining[offset + order - 3];
    if (coefficient === undefined) {
      throw new EphemerisFormatError("Coefficient lookup exceeded the binary layout");
    }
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

function barycentricStateAt(
  body: BodyData,
  etSeconds: number,
  startEtSeconds: number,
  endEtSeconds: number,
): [number, number, number, number, number, number] {
  const relative = Math.min(
    endEtSeconds - startEtSeconds,
    Math.max(0, etSeconds - startEtSeconds),
  );
  const segmentIndex = Math.min(
    body.manifest.segmentCount - 1,
    Math.floor(relative / body.manifest.segmentSpanSeconds),
  );
  const segmentStart =
    startEtSeconds + segmentIndex * body.manifest.segmentSpanSeconds;
  const halfSpanSeconds = body.manifest.segmentSpanSeconds / 2;
  const x = (etSeconds - (segmentStart + halfSpanSeconds)) / halfSpanSeconds;
  const remainingAxisStride = body.manifest.degree - 2;
  const leadingBase = segmentIndex * 9;
  const remainingBase = segmentIndex * 3 * remainingAxisStride;
  const state: [number, number, number, number, number, number] = [
    0, 0, 0, 0, 0, 0,
  ];

  for (let axis = 0; axis < 3; axis += 1) {
    const c0 = body.leading[leadingBase + axis * 3];
    const c1 = body.leading[leadingBase + axis * 3 + 1];
    const c2 = body.leading[leadingBase + axis * 3 + 2];
    if (c0 === undefined || c1 === undefined || c2 === undefined) {
      throw new EphemerisFormatError("Leading coefficient lookup exceeded the binary layout");
    }
    const [position, velocity] = evaluateAxis(
      c0,
      c1,
      c2,
      body.remaining,
      remainingBase + axis * remainingAxisStride,
      body.manifest.degree,
      x,
      halfSpanSeconds,
    );
    state[axis] = position;
    state[axis + 3] = velocity;
  }
  return state;
}

export function parseEphemerisAsset(
  buffer: ArrayBuffer,
  rawManifest: unknown,
): EphemerisReader {
  const manifest = parseEphemerisRuntimeManifest(rawManifest);
  if (buffer.byteLength !== manifest.asset.bytes) {
    throw new EphemerisFormatError("Ephemeris asset byte length does not match manifest");
  }
  const { header, payloadOffset } = readBinaryHeader(buffer);
  assertHeaderContract(header, manifest);
  const bodyData = createBodyData(buffer, payloadOffset, header.bodies, manifest);
  const sun = bodyData.get("sun");
  if (sun === undefined) {
    throw new EphemerisFormatError("Ephemeris asset is missing the Sun");
  }

  return {
    manifest,
    stateAt(body, etSeconds) {
      if (!Number.isFinite(etSeconds)) {
        throw new EphemerisRangeError("Ephemeris time must be finite");
      }
      if (
        etSeconds < manifest.coverage.startEtSeconds ||
        etSeconds > manifest.coverage.endEtSeconds
      ) {
        throw new EphemerisRangeError("Epoch is outside ephemeris coverage");
      }
      const target = bodyData.get(body);
      if (target === undefined || body === "sun") {
        throw new EphemerisRangeError(`Body is not a selectable ephemeris endpoint: ${body}`);
      }
      const targetState = barycentricStateAt(
        target,
        etSeconds,
        manifest.coverage.startEtSeconds,
        manifest.coverage.endEtSeconds,
      );
      const sunState = barycentricStateAt(
        sun,
        etSeconds,
        manifest.coverage.startEtSeconds,
        manifest.coverage.endEtSeconds,
      );
      return {
        positionKm: [
          targetState[0] - sunState[0],
          targetState[1] - sunState[1],
          targetState[2] - sunState[2],
        ],
        velocityKmS: [
          targetState[3] - sunState[3],
          targetState[4] - sunState[4],
          targetState[5] - sunState[5],
        ],
      };
    },
  };
}
