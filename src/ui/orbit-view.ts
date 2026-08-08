import { CELESTIAL_BODY_IDS, bodyLabel, type CelestialBodyId } from "../domain/bodies";
import type { CalculationState } from "../state/defaults";
import type { CalculationExperienceResult } from "../worker/protocol";
import { norm, type Vector3 } from "../orbital/vector";

const MIN_RADIUS_KM = 45_000_000;
const MAX_RADIUS_KM = 7_500_000_000;

interface Point { x: number; y: number }

export class OrbitView {
  readonly #canvas: HTMLCanvasElement;
  readonly #summary: HTMLElement;
  #result: CalculationExperienceResult | null = null;
  #state: CalculationState | null = null;
  #points = new Map<CelestialBodyId, Point>();

  constructor(readonly stage: HTMLElement) {
    this.#canvas = document.createElement("canvas");
    this.#canvas.className = "transfer-canvas";
    this.#canvas.setAttribute("aria-hidden", "true");
    stage.prepend(this.#canvas);
    this.#summary = document.createElement("p");
    this.#summary.className = "visually-hidden";
    this.#summary.dataset.testid = "orbit-text-summary";
    stage.after(this.#summary);
    new ResizeObserver(() => this.#draw()).observe(stage);
  }

  render(result: CalculationExperienceResult, state: CalculationState): void {
    this.#result = result;
    this.#state = state;
    this.#points.clear();
    for (const body of CELESTIAL_BODY_IDS) {
      const point = projectOrbitPosition(result.departurePositionsEclipticKm[body]);
      this.#points.set(body, point);
      const button = this.stage.querySelector<HTMLElement>(`[data-body="${body}"]`);
      button?.style.setProperty("--body-x", `${point.x}%`);
      button?.style.setProperty("--body-y", `${point.y}%`);
    }
    this.#summary.textContent = `At departure, ${CELESTIAL_BODY_IDS.map((body) => {
      const point = this.#points.get(body)!;
      return `${bodyLabel(body)} is displayed at ${point.x.toFixed(1)} percent across and ${point.y.toFixed(1)} percent down`;
    }).join("; ")}. The selected transfer runs from ${bodyLabel(state.from)} at departure to ${bodyLabel(state.to)} at arrival.`;
    this.#draw();
    requestAnimationFrame(() => this.#resolveLabelCollisions());
  }

  #resolveLabelCollisions(): void {
    const labels = CELESTIAL_BODY_IDS.map((body) =>
      this.stage.querySelector<HTMLElement>(`[data-body="${body}"] .body-label`),
    ).filter((label): label is HTMLElement => label !== null);
    for (const label of labels) label.style.transform = "";
    const accepted: DOMRect[] = [];
    for (const [index, label] of labels.entries()) {
      let shift = 0;
      let bounds = label.getBoundingClientRect();
      while (accepted.some((other) => overlaps(bounds, other)) && Math.abs(shift) < 54) {
        shift += index % 2 === 0 ? 14 : -14;
        label.style.transform = `translateY(${shift}px)`;
        bounds = label.getBoundingClientRect();
      }
      accepted.push(bounds);
    }
  }

  #draw(): void {
    const bounds = this.stage.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return;
    const ratio = window.devicePixelRatio || 1;
    this.#canvas.width = Math.round(bounds.width * ratio);
    this.#canvas.height = Math.round(bounds.height * ratio);
    const context = this.#canvas.getContext("2d");
    if (context === null) return;
    context.scale(ratio, ratio);
    context.clearRect(0, 0, bounds.width, bounds.height);
    if (this.#result === null || this.#state === null) return;
    const start = this.#points.get(this.#state.from);
    const arrivalVector = this.#result.arrivalPositionEclipticKm;
    if (start === undefined || arrivalVector === null) return;
    const end = projectOrbitPosition(arrivalVector);
    const sx = start.x / 100 * bounds.width;
    const sy = start.y / 100 * bounds.height;
    const ex = end.x / 100 * bounds.width;
    const ey = end.y / 100 * bounds.height;
    context.strokeStyle = getComputedStyle(this.stage).getPropertyValue("--accent-strong");
    context.lineWidth = 2;
    context.setLineDash([7, 5]);
    context.beginPath();
    context.moveTo(sx, sy);
    context.quadraticCurveTo(bounds.width / 2, bounds.height / 2, ex, ey);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = getComputedStyle(this.stage).getPropertyValue("--destination");
    context.beginPath();
    context.arc(ex, ey, 6, 0, 2 * Math.PI);
    context.fill();
  }
}

function overlaps(a: DOMRect, b: DOMRect): boolean {
  const padding = 3;
  return !(
    a.right + padding < b.left
    || a.left > b.right + padding
    || a.bottom + padding < b.top
    || a.top > b.bottom + padding
  );
}

export function projectOrbitPosition(position: Vector3): Point {
  const radius = norm(position);
  const normalized = Math.max(0, Math.min(1, Math.log(radius / MIN_RADIUS_KM) / Math.log(MAX_RADIUS_KM / MIN_RADIUS_KM)));
  const displayRadius = 9 + normalized * 37;
  const angle = Math.atan2(position[1], position[0]);
  return {
    x: 50 + Math.cos(angle) * displayRadius,
    y: 50 - Math.sin(angle) * displayRadius,
  };
}
