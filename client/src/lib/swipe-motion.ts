/** Positions are in pixels, velocities in pixels per millisecond. */
export function springStep(pose: { x: number; y: number; vx: number; vy: number }, elapsed: number) {
  // Integrate in short steps so a dropped frame cannot destabilize the return spring.
  for (let remaining = Math.min(34, elapsed); remaining > 0;) {
    const ms = Math.min(8, remaining);
    pose.vx += (-170 * pose.x / 1000 - 20 * pose.vx) * ms / 1000;
    pose.vy += (-170 * pose.y / 1000 - 20 * pose.vy) * ms / 1000;
    pose.x += pose.vx * ms;
    pose.y += pose.vy * ms;
    remaining -= ms;
  }
}
