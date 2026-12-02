/** Acceleration in m/s². Positive grade rises in the direction of travel. */
export function bikeAcceleration(speed: number, grade: number, pedal: number, brake: number): number {
  return pedal * 4.2 - 9.81 * grade - 0.45 - 0.022 * speed * speed - brake * 8;
}
