import {materialLimits} from './materials';

/** When the whole page exceeds a single vision request, include first and last
 * screens and evenly spaced samples between them. The full set stays local. */
export function layoutScreens(images: string[]) {
  const count = Math.min(images.length, materialLimits.vacancyScreens);
  return Array.from({length:count}, (_, index) =>
    count === 1 ? 0 : Math.round(index * (images.length - 1) / (count - 1)));
}
