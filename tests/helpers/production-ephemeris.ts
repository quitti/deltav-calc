import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import manifest from "../../public/ephemeris/manifest.json";

import { parseEphemerisAsset } from "../../src/ephemeris/reader";

const assetUrl = new URL(`../../public${manifest.asset.url}`, import.meta.url);
const bytes = readFileSync(fileURLToPath(assetUrl));
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

export const productionEphemeris = parseEphemerisAsset(buffer, manifest);
