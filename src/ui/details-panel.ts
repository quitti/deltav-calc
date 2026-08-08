import { formatEtSecondsAsTdb } from "../domain/time";
import type { CalculationState } from "../state/defaults";
import type { CalculationExperienceResult } from "../worker/protocol";

export function renderCalculationDetails(
  container: HTMLElement,
  state: CalculationState,
  result: CalculationExperienceResult | null,
): void {
  if (result?.transfers.primary.best === null || result === null) {
    container.innerHTML = "<p>Calculation details will appear after a valid transfer settles.</p>";
    return;
  }
  const best = result.transfers.primary.best;
  const transfer = best.transfer;
  const opportunity = result.hohmann;
  container.innerHTML = `
    <h3>Transfer breakdown</h3>
    <dl class="details-list">
      <div><dt>Model</dt><dd><code>${transfer.modelVersion}</code></dd></div>
      <div><dt>Data</dt><dd><code>de442-browser-v1</code></dd></div>
      <div><dt>Lambert branch</dt><dd>Zero-revolution prograde, ${transfer.lambert.transferAngleClass} angle, ${transfer.lambert.iterations} iterations</dd></div>
      <div><dt>Departure burn</dt><dd>${transfer.departureBurn.burnKmS.toFixed(6)} km/s; v∞ ${transfer.departureBurn.vInfinityKmS.toFixed(6)} km/s</dd></div>
      <div><dt>Arrival capture</dt><dd>${transfer.arrivalBurn.burnKmS.toFixed(6)} km/s; v∞ ${transfer.arrivalBurn.vInfinityKmS.toFixed(6)} km/s</dd></div>
      <div><dt>Minimum solar distance</dt><dd>${Math.round(transfer.minimumTransferArcRadiusKm).toLocaleString()} km</dd></div>
      <div><dt>Search horizon</dt><dd>${result.transfers.primary.horizonDays.toFixed(3)} days${result.transfers.primary.horizonDays < state.maxDays ? " (coverage shortened)" : ""}</dd></div>
    </dl>
    <h3>Next idealized Hohmann opportunity</h3>
    ${opportunity.status === "ok" ? `
      <p><strong>${formatEtSecondsAsTdb(opportunity.opportunityEtSeconds)}</strong>, ${opportunity.daysFromSelectedDate.toFixed(1)} days after the selected date; nominal flight time ${opportunity.nominalTransferDays.toFixed(1)} days.</p>
    ` : "<p>No later Hohmann opportunity within ephemeris coverage.</p>"}
    <p class="details-note-inline">Idealized circular, coplanar comparison. This is an educational patched-conic estimate, not mission-planning guidance.</p>
  `;
}
