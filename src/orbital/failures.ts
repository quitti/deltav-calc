export type TransferFailureCode =
  | "invalid-input"
  | "collinear-geometry"
  | "non-convergence"
  | "solar-intersection"
  | "ephemeris-range"
  | "cancelled"
  | "no-valid-transfer";

export class TransferFailure extends Error {
  override readonly name = "TransferFailure";

  constructor(
    readonly code: TransferFailureCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
