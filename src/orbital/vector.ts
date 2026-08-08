export type Vector3 = readonly [number, number, number];

export function add(a: Vector3, b: Vector3): Vector3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function subtract(a: Vector3, b: Vector3): Vector3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale(vector: Vector3, scalar: number): Vector3 {
  return [vector[0] * scalar, vector[1] * scalar, vector[2] * scalar];
}

export function dot(a: Vector3, b: Vector3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a: Vector3, b: Vector3): Vector3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function norm(vector: Vector3): number {
  return Math.hypot(vector[0], vector[1], vector[2]);
}

export function unit(vector: Vector3): Vector3 {
  const magnitude = norm(vector);
  if (!(magnitude > 0) || !Number.isFinite(magnitude)) {
    throw new RangeError("Cannot normalize a zero or non-finite vector");
  }
  return scale(vector, 1 / magnitude);
}

export function assertFiniteVector(vector: Vector3, label: string): void {
  if (!vector.every(Number.isFinite)) {
    throw new TypeError(`${label} must contain only finite components`);
  }
}
