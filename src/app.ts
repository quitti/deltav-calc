import "./styles.css";

import {
  CELESTIAL_BODY_IDS,
  bodyLabel,
  isCelestialBodyId,
  type CelestialBodyId,
} from "./domain/bodies";
import { calendarDateFromEtSeconds, calendarDateTdbToEtSeconds } from "./domain/time";
import type { CalculationState } from "./state/defaults";
import { persistTheme, readStoredTheme, type Theme } from "./state/theme";
import {
  parseCalculationState,
  serializeCalculationState,
} from "./state/url-state";
import { renderResultCard } from "./ui/result-card";
import { renderCalculationDetails } from "./ui/details-panel";
import { OrbitView } from "./ui/orbit-view";
import type {
  BestDayRequest,
  CalculateRequest,
  CalculationExperienceResult,
  CalculationWorkerResponse,
} from "./worker/protocol";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const BODY_COORDINATES: Record<CelestialBodyId, { x: number; y: number }> = {
  mercury: { x: 60, y: 37 },
  venus: { x: 45, y: 29 },
  earth: { x: 59, y: 27 },
  mars: { x: 39, y: 38 },
  jupiter: { x: 70, y: 41 },
  saturn: { x: 29, y: 24 },
  uranus: { x: 80, y: 22 },
  neptune: { x: 19, y: 47 },
  pluto: { x: 87, y: 52 },
};

const app = document.querySelector<HTMLElement>("#app");

if (app === null) {
  throw new Error("Missing application root");
}

const sessionNow = new Date();
const initial = parseCalculationState(window.location.search, sessionNow);
let calculationState = initial.state;
let activeEndpoint: "from" | "to" = "to";
let theme: Theme = readStoredTheme(getStorage());
let calculationWorker: Worker | null = null;
let activeCalculationRequestId = "";
let activeBestDayRequestId = "";
let settledResult: CalculationExperienceResult | null = null;
let calculationError = "";
let requestSequence = 0;

document.documentElement.dataset.theme = theme;

const bodyOptions = CELESTIAL_BODY_IDS.map(
  (id) => `<option value="${bodyLabel(id)}"></option>`,
).join("");
const monthOptions = MONTH_NAMES.map(
  (name, index) => `<option value="${index + 1}">${name}</option>`,
).join("");
const bodyButtons = CELESTIAL_BODY_IDS.map((id) => {
  const coordinates = BODY_COORDINATES[id];
  return `
    <button class="body-button" style="--body-x: ${coordinates.x}%; --body-y: ${(coordinates.y / 70) * 100}%" type="button" data-body="${id}" aria-label="Select ${bodyLabel(id)}">
      <span class="body-dot body-dot--${id}" aria-hidden="true"></span>
      <span class="body-label">${bodyLabel(id)}</span>
    </button>
  `;
}).join("");

app.className = "app-shell";
app.innerHTML = `
  <header class="site-header">
    <div>
      <p class="eyebrow">Solar System transfer explorer</p>
      <h1>Delta-v Calculator</h1>
      <p class="lede">Compare estimated reference-orbit transfers with a date-faithful view of the Solar System.</p>
    </div>
    <span class="estimate-badge">Educational estimate</span>
  </header>

  <p id="app-status" class="status" role="status" aria-live="polite"></p>

  <section class="top-grid" aria-label="Transfer inputs and result">
    <form class="control-card" novalidate>
      <fieldset>
        <legend>Route</legend>
        <p id="route-help" class="field-help">Focus From or To, then choose a labeled body below. You can also type a body name.</p>
        <div class="route-grid">
          <label class="field">
            <span>From</span>
            <input id="from-body" role="combobox" aria-controls="body-options" aria-describedby="route-help" aria-autocomplete="list" list="body-options" autocomplete="off" />
          </label>
          <button id="swap-route" class="icon-button" type="button" aria-label="Swap departure and destination" title="Swap departure and destination">⇄</button>
          <label class="field">
            <span>To</span>
            <input id="to-body" role="combobox" aria-controls="body-options" aria-describedby="route-help" aria-autocomplete="list" list="body-options" autocomplete="off" />
          </label>
          <datalist id="body-options">${bodyOptions}</datalist>
        </div>
      </fieldset>

      <fieldset>
        <legend>Departure date</legend>
        <div class="date-grid">
          <label class="field field--year">
            <span>Year</span>
            <input id="departure-year" type="number" min="1549" max="2650" inputmode="numeric" />
          </label>
          <label class="field field--month">
            <span>Month</span>
            <select id="departure-month">${monthOptions}</select>
          </label>
          <label class="field field--day">
            <span>Day</span>
            <input id="departure-day" type="number" min="1" max="31" inputmode="numeric" />
          </label>
          <label class="month-slider field">
            <span>Month slider: <strong data-testid="month-name"></strong></span>
            <input id="month-slider" aria-label="Month slider" type="range" min="1" max="12" step="1" />
          </label>
        </div>
        <button id="best-day" class="secondary-button" type="button">Find best day in next 365 days</button>
      </fieldset>
    </form>

    <aside class="result-card" data-testid="result-card" aria-labelledby="result-title" aria-live="polite"></aside>
  </section>

  <section class="orbit-card" data-testid="solar-system-view" aria-labelledby="orbit-title">
    <div class="section-heading">
      <div>
        <p class="eyebrow">Interactive endpoint selection</p>
        <h2 id="orbit-title">Solar System</h2>
      </div>
      <span class="scale-note">DE442 departure positions · Not to scale</span>
    </div>
    <p id="map-instruction">Selecting a body will replace the active <strong id="active-endpoint">To</strong> endpoint.</p>
    <div class="orbit-stage" data-testid="orbit-stage" aria-describedby="map-instruction">
      <span class="orbit-ring orbit-ring--1" aria-hidden="true"></span>
      <span class="orbit-ring orbit-ring--2" aria-hidden="true"></span>
      <span class="orbit-ring orbit-ring--3" aria-hidden="true"></span>
      <span class="orbit-ring orbit-ring--4" aria-hidden="true"></span>
      <span class="orbit-ring orbit-ring--5" aria-hidden="true"></span>
      <span class="sun" role="img" aria-label="Sun"><span>Sun</span></span>
      ${bodyButtons}
    </div>
    <div class="orbit-legend" aria-label="Endpoint legend">
      <span><i class="legend-key legend-key--from"></i> From</span>
      <span><i class="legend-key legend-key--to"></i> To</span>
      <span>Directions and radial ordering use the settled departure epoch.</span>
    </div>
  </section>

  <details class="settings-card">
    <summary>Settings and calculation details</summary>
    <div class="settings-grid">
      <label class="toggle"><input id="light-theme" type="checkbox" /> <span>Light theme</span></label>
      <label class="toggle"><input id="more-digits" type="checkbox" /> <span>More digits</span></label>
      <label class="toggle"><input id="plane-change" type="checkbox" /> <span>Include plane change</span></label>
      <label class="toggle"><input id="low-delta-v" type="checkbox" /> <span>Show low-delta-v comparison</span></label>
      <label class="field">
        <span>Maximum transfer duration (days)</span>
        <input id="max-days" type="number" min="1" inputmode="numeric" />
      </label>
    </div>
    <p class="details-note">Plane change is included by default. Turning it off shows an optimistic best-case alignment. More digits changes display formatting, not model accuracy.</p>
    <div id="calculation-details" class="calculation-details"></div>
  </details>
`;

function getStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (element === null) {
    throw new Error(`Missing required element: ${selector}`);
  }
  return element;
}

const status = requireElement<HTMLElement>("#app-status");
const fromInput = requireElement<HTMLInputElement>("#from-body");
const toInput = requireElement<HTMLInputElement>("#to-body");
const yearInput = requireElement<HTMLInputElement>("#departure-year");
const monthSelect = requireElement<HTMLSelectElement>("#departure-month");
const monthSlider = requireElement<HTMLInputElement>("#month-slider");
const monthName = requireElement<HTMLElement>("[data-testid='month-name']");
const dayInput = requireElement<HTMLInputElement>("#departure-day");
const maxDaysInput = requireElement<HTMLInputElement>("#max-days");
const lightThemeInput = requireElement<HTMLInputElement>("#light-theme");
const moreDigitsInput = requireElement<HTMLInputElement>("#more-digits");
const planeChangeInput = requireElement<HTMLInputElement>("#plane-change");
const lowDeltaVInput = requireElement<HTMLInputElement>("#low-delta-v");
const activeEndpointLabel = requireElement<HTMLElement>("#active-endpoint");
const resultCard = requireElement<HTMLElement>("[data-testid='result-card']");
const calculationDetails = requireElement<HTMLElement>("#calculation-details");
const bestDayButton = requireElement<HTMLButtonElement>("#best-day");
const bestDayResult = document.createElement("div");
bestDayResult.id = "best-day-result";
bestDayResult.className = "best-day-result";
bestDayButton.after(bestDayResult);
const orbitView = new OrbitView(requireElement<HTMLElement>("[data-testid='orbit-stage']"));

function setStatus(message: string): void {
  status.textContent = message;
}

function writeCanonicalUrl(): void {
  const search = serializeCalculationState(calculationState, sessionNow);
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${search}${window.location.hash}`,
  );
}

function syncControls(): void {
  fromInput.value = bodyLabel(calculationState.from);
  toInput.value = bodyLabel(calculationState.to);
  yearInput.value = String(calculationState.year);
  monthSelect.value = String(calculationState.month);
  monthSlider.value = String(calculationState.month);
  monthName.textContent = MONTH_NAMES[calculationState.month - 1] ?? "Unknown";
  dayInput.value = String(calculationState.day);
  maxDaysInput.value = String(calculationState.maxDays);
  moreDigitsInput.checked = calculationState.precision === "extended";
  planeChangeInput.checked = calculationState.planeChange;
  lowDeltaVInput.checked = calculationState.lowDeltaV;
  lightThemeInput.checked = theme === "light";
  activeEndpointLabel.textContent = activeEndpoint === "from" ? "From" : "To";

  document.querySelectorAll<HTMLButtonElement>("[data-body]").forEach((button) => {
    const id = button.dataset.body;
    const isFrom = id === calculationState.from;
    const isTo = id === calculationState.to;
    button.classList.toggle("is-from", isFrom);
    button.classList.toggle("is-to", isTo);
    button.setAttribute(
      "aria-pressed",
      isFrom || isTo ? "true" : "false",
    );
  });
}

function commitCalculation(next: CalculationState): void {
  const normalized = parseCalculationState(
    serializeCalculationState(next, sessionNow),
    sessionNow,
  );
  calculationState = normalized.state;
  if (normalized.hadInvalidValues) {
    setStatus("Some settings were invalid and have been restored.");
  } else {
    setStatus("Calculation settings updated.");
  }
  writeCanonicalUrl();
  syncControls();
  bestDayResult.replaceChildren();
  startCalculation();
}

function nextRequestId(prefix: string): string {
  requestSequence += 1;
  return `${prefix}-${requestSequence}`;
}

function searchInput() {
  return {
    departureBody: calculationState.from,
    arrivalBody: calculationState.to,
    departureEtSeconds: calendarDateTdbToEtSeconds({
      year: calculationState.year,
      month: calculationState.month,
      day: calculationState.day,
    }),
    configuredMaximumDays: calculationState.maxDays,
    planeMode: calculationState.planeChange
      ? "plane-change-inclusive" as const
      : "best-case-alignment" as const,
  };
}

function renderCalculationSurface(
  phase: "loading" | "ready" | "error",
  stale: boolean,
): void {
  renderResultCard(
    resultCard,
    calculationState,
    settledResult,
    phase,
    stale,
    calculationError,
  );
  renderCalculationDetails(calculationDetails, calculationState, settledResult);
}

function startCalculation(): void {
  calculationWorker?.terminate();
  calculationWorker = new Worker(
    new URL("./worker/calculation-worker.ts", import.meta.url),
    { type: "module" },
  );
  activeCalculationRequestId = nextRequestId("calculation");
  activeBestDayRequestId = "";
  calculationError = "";
  bestDayButton.disabled = true;
  renderCalculationSurface("loading", settledResult !== null);
  setStatus(settledResult === null ? "Loading DE442 data and calculating transfer." : "Inputs changed. Recalculating transfer.");

  calculationWorker.addEventListener("message", (event: MessageEvent<CalculationWorkerResponse>) => {
    const response = event.data;
    if (response.type === "loading") return;
    if (response.type === "progress" && response.requestId === activeBestDayRequestId) {
      setStatus(`Searching departure dates: ${response.completed} of ${response.total}.`);
      bestDayButton.textContent = `Searching… ${response.completed}/${response.total}`;
      return;
    }
    if (response.type === "calculation-result" && response.requestId === activeCalculationRequestId) {
      settledResult = response.result;
      calculationError = "";
      renderCalculationSurface("ready", false);
      orbitView.render(response.result, calculationState);
      bestDayButton.disabled = false;
      bestDayButton.textContent = "Find best day in next 365 days";
      setStatus("Transfer calculation complete.");
      return;
    }
    if (response.type === "best-day-result" && response.requestId === activeBestDayRequestId) {
      bestDayButton.disabled = false;
      bestDayButton.textContent = "Find best day in next 365 days";
      const winner = response.result.winner;
      if (winner === null) {
        bestDayResult.textContent = "No valid departure was found in the covered candidate dates.";
      } else {
        const date = calendarDateFromEtSeconds(winner.departureEtSeconds);
        bestDayResult.innerHTML = `
          <p><strong>Best candidate:</strong> ${formatCalendarDate(date)}, ${winner.objectiveKmS.toFixed(calculationState.precision === "extended" ? 4 : 2)} km/s over ${winner.durationDays.toFixed(1)} days.</p>
          <button class="secondary-button use-best-day" type="button" data-et="${winner.departureEtSeconds}">Use this date</button>
        `;
      }
      setStatus(`Best-day search complete across ${response.result.candidateCount} candidate dates.`);
      return;
    }
    if (response.type === "error") {
      if (response.requestId === activeBestDayRequestId) {
        bestDayButton.disabled = false;
        bestDayButton.textContent = "Find best day in next 365 days";
        bestDayResult.textContent = `Best-day search failed: ${response.message}`;
      } else if (response.requestId === activeCalculationRequestId) {
        calculationError = response.message;
        renderCalculationSurface("error", settledResult !== null);
      }
      setStatus(`Calculation error: ${response.message}`);
    }
  });
  calculationWorker.addEventListener("error", () => {
    calculationError = "The calculation worker could not be loaded.";
    renderCalculationSurface("error", settledResult !== null);
    setStatus(calculationError);
  });
  const request: CalculateRequest = {
    type: "calculate",
    requestId: activeCalculationRequestId,
    input: searchInput(),
    includeLowDeltaV: calculationState.lowDeltaV,
  };
  calculationWorker.postMessage(request);
}

function formatCalendarDate(date: { year: number; month: number; day: number }): string {
  return `${String(date.year).padStart(4, "0")}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")} TDB`;
}

function bodyIdFromInput(value: string): CelestialBodyId | null {
  const normalized = value.trim().toLowerCase();
  return isCelestialBodyId(normalized) ? normalized : null;
}

function selectBody(endpoint: "from" | "to", id: CelestialBodyId): void {
  const opposite = endpoint === "from" ? calculationState.to : calculationState.from;
  if (id === opposite) {
    setStatus("Departure and destination must be different bodies.");
    syncControls();
    return;
  }

  commitCalculation({ ...calculationState, [endpoint]: id });
}

function commitBodyInput(endpoint: "from" | "to", input: HTMLInputElement): void {
  const id = bodyIdFromInput(input.value);
  if (id === null) {
    setStatus("Choose one of the listed Solar System bodies.");
    syncControls();
    return;
  }
  selectBody(endpoint, id);
}

for (const [endpoint, input] of [
  ["from", fromInput],
  ["to", toInput],
] as const) {
  input.addEventListener("focus", () => {
    activeEndpoint = endpoint;
    syncControls();
  });
  input.addEventListener("change", () => commitBodyInput(endpoint, input));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitBodyInput(endpoint, input);
    }
  });
}

requireElement<HTMLButtonElement>("#swap-route").addEventListener("click", () => {
  commitCalculation({
    ...calculationState,
    from: calculationState.to,
    to: calculationState.from,
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-body]").forEach((button) => {
  button.addEventListener("click", () => {
    const id = button.dataset.body;
    if (id !== undefined && isCelestialBodyId(id)) {
      selectBody(activeEndpoint, id);
    }
  });
});

yearInput.addEventListener("change", () => {
  commitCalculation({ ...calculationState, year: Number(yearInput.value) });
});
monthSelect.addEventListener("change", () => {
  commitCalculation({ ...calculationState, month: Number(monthSelect.value) });
});
monthSlider.addEventListener("input", () => {
  commitCalculation({ ...calculationState, month: Number(monthSlider.value) });
});
dayInput.addEventListener("change", () => {
  commitCalculation({ ...calculationState, day: Number(dayInput.value) });
});
maxDaysInput.addEventListener("change", () => {
  commitCalculation({ ...calculationState, maxDays: Number(maxDaysInput.value) });
});
moreDigitsInput.addEventListener("change", () => {
  commitCalculation({
    ...calculationState,
    precision: moreDigitsInput.checked ? "extended" : "standard",
  });
});
planeChangeInput.addEventListener("change", () => {
  commitCalculation({
    ...calculationState,
    planeChange: planeChangeInput.checked,
  });
});
lowDeltaVInput.addEventListener("change", () => {
  commitCalculation({
    ...calculationState,
    lowDeltaV: lowDeltaVInput.checked,
  });
});
lightThemeInput.addEventListener("change", () => {
  theme = lightThemeInput.checked ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  persistTheme(theme, getStorage());
  setStatus(`${theme === "light" ? "Light" : "Dark"} theme selected.`);
});
bestDayButton.addEventListener("click", () => {
  if (calculationWorker === null || settledResult === null) return;
  activeBestDayRequestId = nextRequestId("best-day");
  bestDayButton.disabled = true;
  bestDayButton.textContent = "Searching… 0/365";
  bestDayResult.textContent = "Searching exactly 365 candidate dates when coverage permits.";
  const request: BestDayRequest = {
    type: "best-day",
    requestId: activeBestDayRequestId,
    input: searchInput(),
  };
  calculationWorker.postMessage(request);
});
bestDayResult.addEventListener("click", (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>("[data-et]");
  if (button === null) return;
  const date = calendarDateFromEtSeconds(Number(button.dataset.et));
  commitCalculation({
    ...calculationState,
    year: date.year,
    month: date.month,
    day: date.day,
  });
});
resultCard.addEventListener("click", (event) => {
  if ((event.target as Element).closest("[data-retry-calculation]") !== null) {
    startCalculation();
  }
});
requireElement<HTMLFormElement>("form").addEventListener("submit", (event) => {
  event.preventDefault();
});

writeCanonicalUrl();
syncControls();
startCalculation();
if (initial.hadInvalidValues) {
  setStatus("Some shared settings were invalid and have been restored.");
}
