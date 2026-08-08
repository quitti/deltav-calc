import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeManifestPath = path.join(repositoryRoot, "public/ephemeris/manifest.json");
const residualReportPath = path.join(
  repositoryRoot,
  "data/generated/de442-browser-v1.residuals.json",
);
const maximumAssetBytes = 25 * 1024 * 1024;
const expectedBodyIds = [
  "mercury",
  "venus",
  "earth",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
  "pluto",
  "sun",
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function readHeader(asset) {
  assert(asset.subarray(0, 8).toString("ascii") === "DVEPH001", "Unexpected asset magic");
  const headerLength = asset.readUInt32LE(8);
  const headerEnd = 12 + headerLength;
  assert(headerLength > 0 && headerEnd <= asset.length, "Invalid binary header length");
  const payloadOffset = Math.ceil(headerEnd / 8) * 8;
  assert(payloadOffset < asset.length, "Asset has no coefficient payload");
  return {
    header: JSON.parse(asset.subarray(12, headerEnd).toString("utf8")),
    payloadOffset,
  };
}

const manifest = JSON.parse(await readFile(runtimeManifestPath, "utf8"));
const residuals = JSON.parse(await readFile(residualReportPath, "utf8"));
assert(manifest.schemaVersion === 1, "Unsupported runtime manifest schema");
assert(manifest.datasetId === "de442-browser-v1", "Unexpected dataset id");
assert(manifest.format === "deltav-chebyshev-position-v1", "Unexpected data format");
assert(manifest.coverage.startEtSeconds === -14200747200, "Unexpected start coverage");
assert(manifest.coverage.endEtSeconds === 20514081600, "Unexpected end coverage");
assert(
  JSON.stringify(manifest.bodies.map((body) => body.id)) === JSON.stringify(expectedBodyIds),
  "Runtime manifest body set or order is incomplete",
);

const assetFilename = path.basename(manifest.asset.url);
assert(
  assetFilename === `de442-browser-v1.${manifest.asset.sha256}.bin`,
  "Asset filename is not content-addressed",
);
const asset = await readFile(path.join(repositoryRoot, "public/ephemeris", assetFilename));
assert(asset.length === manifest.asset.bytes, "Asset byte length does not match manifest");
assert(asset.length <= maximumAssetBytes, "Asset exceeds the 25 MiB static-file ceiling");
assert(sha256(asset) === manifest.asset.sha256, "Asset SHA-256 does not match manifest");

const { header, payloadOffset } = readHeader(asset);
assert(header.format === manifest.format, "Binary format does not match manifest");
assert(header.sourceSha256 === manifest.source.sha256, "Source hash does not match manifest");
assert(header.startEtSeconds === manifest.coverage.startEtSeconds, "Binary start coverage mismatch");
assert(header.endEtSeconds === manifest.coverage.endEtSeconds, "Binary end coverage mismatch");
assert(sha256(asset.subarray(payloadOffset)) === manifest.asset.payloadSha256, "Payload SHA-256 mismatch");
assert(header.payloadSha256 === manifest.asset.payloadSha256, "Header payload SHA-256 mismatch");
assert(header.bodies.length === manifest.bodies.length, "Binary body count mismatch");

for (const body of manifest.bodies) {
  const binaryBody = header.bodies.find((candidate) => candidate.target === body.targetId);
  assert(binaryBody, `Binary target missing for ${body.id}`);
  for (const field of [
    "degree",
    "segmentCount",
    "segmentSpanSeconds",
    "leadingOffsetBytes",
    "leadingCount",
    "remainingOffsetBytes",
    "remainingCount",
  ]) {
    assert(binaryBody[field] === body[field], `Binary ${field} mismatch for ${body.id}`);
  }
  const leadingEnd = payloadOffset + body.leadingOffsetBytes + body.leadingCount * 8;
  const remainingEnd = payloadOffset + body.remainingOffsetBytes + body.remainingCount * 4;
  assert(leadingEnd <= asset.length && remainingEnd <= asset.length, `Coefficient bounds invalid for ${body.id}`);
}

assert(residuals.assetSha256 === manifest.asset.sha256, "Residual report asset hash mismatch");
assert(residuals.payloadSha256 === manifest.asset.payloadSha256, "Residual report payload hash mismatch");
assert(residuals.passesPositionGate === true, "Position residual gate failed");
assert(residuals.passesVelocityGate === true, "Velocity residual gate failed");
assert(residuals.heliocentric.bodies.length === expectedBodyIds.length - 1, "Residual endpoint set is incomplete");
for (const body of residuals.heliocentric.bodies) {
  assert(body.maxPositionErrorKm <= residuals.positionGateKm, `Position residual failed for target ${body.target}`);
  assert(
    body.maxVelocityErrorKmPerSecond <= residuals.velocityGateKmS,
    `Velocity residual failed for target ${body.target}`,
  );
}

console.log(
  JSON.stringify(
    {
      asset: assetFilename,
      bytes: asset.length,
      bodies: manifest.bodies.length,
      coverage: [manifest.coverage.startEtSeconds, manifest.coverage.endEtSeconds],
      positionGate: "pass",
      velocityGate: "pass",
    },
    null,
    2,
  ),
);
