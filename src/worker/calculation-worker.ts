/// <reference lib="webworker" />
import { parseEphemerisAsset, type EphemerisReader } from "../ephemeris/reader";
import { TransferFailure } from "../orbital/failures";
import { CELESTIAL_BODY_IDS } from "../domain/bodies";
import { findNextHohmannOpportunity, toEclipticJ2000 } from "../orbital/hohmann-opportunity";
import { calculateTransferOptions, searchBestDepartureDayAsync } from "../orbital/transfer-search";
import {
  isCalculationWorkerRequest,
  type CalculationWorkerResponse,
} from "./protocol";

declare const self: DedicatedWorkerGlobalScope;

const cancelled = new Set<string>();
let readerPromise: Promise<EphemerisReader> | null = null;

function post(response: CalculationWorkerResponse): void {
  self.postMessage(response);
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function loadReader(): Promise<EphemerisReader> {
  const manifestResponse = await fetch("/ephemeris/manifest.json");
  if (!manifestResponse.ok) throw new Error(`Ephemeris manifest request failed (${manifestResponse.status})`);
  const manifest: unknown = await manifestResponse.json();
  if (typeof manifest !== "object" || manifest === null || !("asset" in manifest)) {
    throw new Error("Ephemeris manifest has an invalid shape");
  }
  const asset = (manifest as { asset?: { url?: unknown; sha256?: unknown } }).asset;
  if (typeof asset?.url !== "string" || typeof asset.sha256 !== "string") {
    throw new Error("Ephemeris manifest asset is invalid");
  }
  const assetResponse = await fetch(asset.url);
  if (!assetResponse.ok) throw new Error(`Ephemeris asset request failed (${assetResponse.status})`);
  const buffer = await assetResponse.arrayBuffer();
  if (await sha256Hex(buffer) !== asset.sha256) throw new Error("Ephemeris asset hash mismatch");
  return parseEphemerisAsset(buffer, manifest);
}

function readerForRequest(requestId: string): Promise<EphemerisReader> {
  post({ type: "loading", requestId });
  readerPromise ??= loadReader().catch((error) => {
    readerPromise = null;
    throw error;
  });
  return readerPromise;
}

self.addEventListener("message", (event: MessageEvent<unknown>) => {
  if (!isCalculationWorkerRequest(event.data)) return;
  const request = event.data;
  if (request.type === "cancel") {
    cancelled.add(request.targetRequestId);
    post({ type: "cancelled", requestId: request.targetRequestId });
    return;
  }
  void (async () => {
    try {
      const reader = await readerForRequest(request.requestId);
      if (cancelled.has(request.requestId)) throw new TransferFailure("cancelled", "Calculation cancelled");
      if (request.type === "calculate") {
        const transfers = calculateTransferOptions(reader, request.input, request.includeLowDeltaV);
        const hohmann = findNextHohmannOpportunity(reader, {
          departureBody: request.input.departureBody,
          arrivalBody: request.input.arrivalBody,
          selectedEtSeconds: request.input.departureEtSeconds,
        });
        const departurePositionsEclipticKm = Object.fromEntries(
          CELESTIAL_BODY_IDS.map((body) => [
            body,
            toEclipticJ2000(reader.stateAt(body, request.input.departureEtSeconds).positionKm),
          ]),
        ) as Record<(typeof CELESTIAL_BODY_IDS)[number], readonly [number, number, number]>;
        const arrivalPositionEclipticKm = transfers.primary.best === null
          ? null
          : toEclipticJ2000(
              reader.stateAt(
                request.input.arrivalBody,
                transfers.primary.best.transfer.arrivalEtSeconds,
              ).positionKm,
            );
        post({
          type: "calculation-result",
          requestId: request.requestId,
          result: { transfers, hohmann, departurePositionsEclipticKm, arrivalPositionEclipticKm },
        });
      } else {
        const result = await searchBestDepartureDayAsync(
          reader,
          request.input,
          (completed, total) => post({ type: "progress", requestId: request.requestId, completed, total }),
          () => cancelled.has(request.requestId),
        );
        post({ type: "best-day-result", requestId: request.requestId, result });
      }
    } catch (error) {
      if (error instanceof TransferFailure && error.code === "cancelled") {
        post({ type: "cancelled", requestId: request.requestId });
      } else {
        post({
          type: "error",
          requestId: request.requestId,
          code: error instanceof TransferFailure ? error.code : "worker-failure",
          message: error instanceof Error ? error.message : "Unknown calculation error",
        });
      }
    } finally {
      cancelled.delete(request.requestId);
    }
  })();
});
