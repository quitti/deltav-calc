import { bodyLabel } from "../domain/bodies";
import { formatEtSecondsAsTdb } from "../domain/time";
import type { CalculationState } from "../state/defaults";
import type { CalculationExperienceResult } from "../worker/protocol";

export function renderResultCard(
  container: HTMLElement,
  state: CalculationState,
  result: CalculationExperienceResult | null,
  phase: "loading" | "ready" | "error",
  stale: boolean,
  errorMessage = "",
): void {
  const digits = state.precision === "extended" ? 4 : 2;
  const title = `${bodyLabel(state.from)} to ${bodyLabel(state.to)}`;
  container.classList.toggle("is-stale", stale);
  container.setAttribute("aria-busy", phase === "loading" ? "true" : "false");
  if (result === null) {
    container.innerHTML = `
      <p class="eyebrow">${phase === "error" ? "Calculation unavailable" : "Calculating transfer"}</p>
      <h2 id="result-title">${title}</h2>
      <p class="result-state">${phase === "error" ? escapeHtml(errorMessage) : "Loading DE442 data and searching valid flight durations…"}</p>
      ${phase === "error" ? "<button class=\"secondary-button\" type=\"button\" data-retry-calculation>Retry calculation</button>" : ""}
    `;
    return;
  }
  const primary = result.transfers.primary.best;
  if (primary === null) {
    container.innerHTML = `
      <p class="eyebrow">No valid transfer</p>
      <h2 id="result-title">${title}</h2>
      <p class="result-state">No transfer found within the selected duration.</p>
      ${stale ? "<p class=\"stale-note\">Previous result shown while recalculating.</p>" : ""}
    `;
    return;
  }
  const transfer = primary.transfer;
  const low = result.transfers.lowDeltaV?.best ?? null;
  container.innerHTML = `
    <p class="eyebrow">Calculated DE442 estimate${stale ? " · Updating" : ""}</p>
    <h2 id="result-title">${title}</h2>
    <p class="placeholder-value" data-testid="calculated-value">${primary.objectiveKmS.toFixed(digits)} km/s</p>
    ${stale ? "<p class=\"stale-note\">Inputs changed. This result is stale until the replacement calculation completes.</p>" : ""}
    <dl>
      <div><dt>Departure</dt><dd>${formatEtSecondsAsTdb(transfer.departureEtSeconds)}</dd></div>
      <div><dt>Arrival</dt><dd>${formatEtSecondsAsTdb(transfer.arrivalEtSeconds)}</dd></div>
      <div><dt>Duration</dt><dd>${primary.durationDays.toFixed(state.precision === "extended" ? 4 : 1)} days</dd></div>
      <div><dt>Burns</dt><dd>${transfer.departureBurn.burnKmS.toFixed(digits)} + ${transfer.arrivalBurn.burnKmS.toFixed(digits)} km/s</dd></div>
    </dl>
    ${low === null ? "" : `
      <section class="comparison-result" aria-label="Low delta-v comparison">
        <h3>Minimum transfer statistics</h3>
        <p><strong>${low.objectiveKmS.toFixed(digits)} km/s</strong> over ${low.durationDays.toFixed(1)} days${low.durationDays > state.maxDays ? " (beyond primary limit)" : ""}.</p>
      </section>
    `}
    <p class="result-note">${state.planeChange ? "Plane-change-inclusive endpoint burns" : "Optimistic best-case alignment"} · 100,000 km barycentric reference orbits</p>
  `;
}

function escapeHtml(value: string): string {
  const node = document.createElement("span");
  node.textContent = value;
  return node.innerHTML;
}
