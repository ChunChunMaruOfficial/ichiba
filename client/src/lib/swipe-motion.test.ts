import { expect, test } from "vitest";
import { springStep } from "./swipe-motion";

test.each([8, 16.7, 34, 120])("the return spring settles after a sharp reversal with %sms frames", (dt) => {
  const pose = { x: 180, y: -85, vx: 2, vy: -2 };
  for (let i = 0; i < 180; i++) {
    springStep(pose, dt);
    expect(Math.abs(pose.x)).toBeLessThan(350);
    expect(Math.abs(pose.y)).toBeLessThan(250);
  }
  expect(Math.hypot(pose.x, pose.y)).toBeLessThan(0.6);
  expect(Math.hypot(pose.vx, pose.vy)).toBeLessThan(0.02);
});
