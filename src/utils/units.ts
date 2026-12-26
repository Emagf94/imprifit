/**
 * Pure unit-conversion and print-resolution utilities for PliegoLocal.
 *
 * Coordinate conventions:
 * - Physical sheet units: centimeters (cm)
 * - Interactive canvas (Konva) units: 1 cm = 10 px
 * - Print export units: 300 DPI by default
 */

export const CM_PER_INCH = 2.54;
export const SCREEN_PX_PER_CM = 10;
export const PRINT_DPI = 300;
export const PRINT_PX_PER_CM = PRINT_DPI / CM_PER_INCH;

export type DpiQualityLevel = 'optimal' | 'acceptable' | 'low';

/**
 * Converts centimeters to interactive screen canvas pixels (1 cm = 10 px).
 */
export function cmToScreenPx(cm: number): number {
  return cm * SCREEN_PX_PER_CM;
}

/**
 * Converts interactive screen canvas pixels (1 cm = 10 px) to centimeters.
 */
export function screenPxToCm(screenPx: number): number {
  return screenPx / SCREEN_PX_PER_CM;
}

/**
 * Converts centimeters to print raster pixels at the given DPI (defaults to 300 DPI).
 */
export function cmToPrintPx(cm: number, dpi: number = PRINT_DPI): number {
  return Math.round((cm / CM_PER_INCH) * dpi);
}

/**
 * Converts print raster pixels at the given DPI (defaults to 300 DPI) to centimeters.
 */
export function printPxToCm(printPx: number, dpi: number = PRINT_DPI): number {
  if (dpi <= 0) return 0;
  return (printPx / dpi) * CM_PER_INCH;
}

/**
 * Converts interactive screen pixels directly to print pixels at the given DPI.
 */
export function screenPxToPrintPx(
  screenPx: number,
  dpi: number = PRINT_DPI,
): number {
  return cmToPrintPx(screenPxToCm(screenPx), dpi);
}

/**
 * Converts print pixels directly to interactive screen pixels.
 */
export function printPxToScreenPx(
  printPx: number,
  dpi: number = PRINT_DPI,
): number {
  return cmToScreenPx(printPxToCm(printPx, dpi));
}

/**
 * Calculates the effective print DPI of an image given its natural pixel dimension
 * and its target physical print size in centimeters.
 */
export function calculateEffectiveDpi(
  naturalPx: number,
  sizeCm: number,
): number {
  if (
    !Number.isFinite(naturalPx) ||
    !Number.isFinite(sizeCm) ||
    naturalPx <= 0 ||
    sizeCm <= 0
  ) {
    return 0;
  }

  return Math.round((naturalPx * CM_PER_INCH) / sizeCm);
}

/**
 * Classifies an effective DPI value for print quality indicators.
 */
export function getDpiQualityLevel(dpi: number): DpiQualityLevel {
  if (dpi >= 250) return 'optimal';
  if (dpi >= 150) return 'acceptable';
  return 'low';
}
