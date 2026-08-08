import "./styles.css";

import {
  CELESTIAL_BODY_IDS,
  bodyLabel,
  isCelestialBodyId,
  type CelestialBodyId,
} from "./domain/bodies";
import { REFERENCE_FIXTURE } from "./demo/reference-fixture";
import type { CalculationState } from "./state/defaults";
import { persistTheme, readStoredTheme, type Theme } from "./state/theme";
import {
  parseCalculationState,
  serializeCalculationState,
} from "./state/url-state";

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

    <aside class="result-card" data-testid="result-card" aria-labelledby="result-title">
      <p class="eyebrow">Static reference fixture</p>
      <h2 id="result-title">Earth to Mars</h2>
      <p class="placeholder-value" data-testid="fixture-value"></p>
      <p class="fixture-warning"><strong>Preview only.</strong> Not calculated from the current controls.</p>
      <p class="current-selection">Current selection: <strong id="current-selection"></strong></p>
      <dl>
        <div><dt>Departure</dt><dd>${REFERENCE_FIXTURE.departureDateTdb} TDB</dd></div>
        <div><dt>Arrival</dt><dd>${REFERENCE_FIXTURE.arrivalDateTdb} TDB</dd></div>
        <div><dt>Duration</dt><dd>${REFERENCE_FIXTURE.durationDays} days</dd></div>
        <div><dt>Burns</dt><dd><span id="fixture-departure-burn"></span> + <span id="fixture-arrival-burn"></span> km/s</dd></div>
      </dl>
      <p class="fixture-source">Fixture <code>${REFERENCE_FIXTURE.id}</code> from the checked-in independent Phase 0 references.</p>
    </aside>
  </section>

  <section class="orbit-card" data-testid="solar-system-view" aria-labelledby="orbit-title">
    <div class="section-heading">
      <div>
        <p class="eyebrow">Interactive endpoint selection</p>
        <h2 id="orbit-title">Solar System</h2>
      </div>
      <span class="scale-note">Illustrative positions · Not to scale</span>
    </div>
    <p id="map-instruction">Selecting a body will replace the active <strong id="active-endpoint">To</strong> endpoint.</p>
    <div class="orbit-stage" data-testid="orbit-stage" aria-describedby="map-instruction">
      <span class="orbit-ring orbit-ring--1" aria-hidden="true"></span>
      <span class="orbit-ring orbit-ring--2" aria-hidden="true"></span>
      <span class="orbit-ring orbit-ring--3" aria-hidden="true"></span>
      <span class="orbit-ring orbit-ring--4" aria-hidden="true"></span>
      <span class="orbit-ring orbit-ring--5" aria-hidden="true"></span>
      <span class="sun" role="img" aria-label="Sun"><span>Sun</span></span>
      <svg class="route-overlay" viewBox="0 0 100 70" preserveAspectRatio="none" aria-hidden="true">
        <line data-testid="route-line" id="route-line" />
      </svg>
      ${bodyButtons}
    </div>
    <div class="orbit-legend" aria-label="Endpoint legend">
      <span><i class="legend-key legend-key--from"></i> From</span>
      <span><i class="legend-key legend-key--to"></i> To</span>
      <span>Positions are illustrative until the DE442 reader is connected.</span>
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
const fixtureValue = requireElement<HTMLElement>("[data-testid='fixture-value']");
const fixtureDepartureBurn = requireElement<HTMLElement>("#fixture-departure-burn");
const fixtureArrivalBurn = requireElement<HTMLElement>("#fixture-arrival-burn");
const currentSelection = requireElement<HTMLElement>("#current-selection");
const routeLine = requireElement<SVGLineElement>("#route-line");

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

  const digits = calculationState.precision === "extended" ? 4 : 2;
  fixtureValue.textContent = `${REFERENCE_FIXTURE.totalDeltaVkmS.toFixed(digits)} km/s`;
  fixtureDepartureBurn.textContent = REFERENCE_FIXTURE.departureBurnKmS.toFixed(
    digits,
  );
  fixtureArrivalBurn.textContent = REFERENCE_FIXTURE.arrivalBurnKmS.toFixed(digits);
  currentSelection.textContent = `${bodyLabel(calculationState.from)} to ${bodyLabel(calculationState.to)}`;

  const fromCoordinates = BODY_COORDINATES[calculationState.from];
  const toCoordinates = BODY_COORDINATES[calculationState.to];
  routeLine.setAttribute("x1", String(fromCoordinates.x));
  routeLine.setAttribute("y1", String(fromCoordinates.y));
  routeLine.setAttribute("x2", String(toCoordinates.x));
  routeLine.setAttribute("y2", String(toCoordinates.y));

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
requireElement<HTMLButtonElement>("#best-day").addEventListener("click", () => {
  setStatus("Best-day search will be connected with the calculation engine.");
});
requireElement<HTMLFormElement>("form").addEventListener("submit", (event) => {
  event.preventDefault();
});

if (initial.hadInvalidValues) {
  setStatus("Some shared settings were invalid and have been restored.");
}
writeCanonicalUrl();
syncControls();
