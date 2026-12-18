import { describe, expect, it } from "vitest";
import { changeStance, jump, paceOf, standing, stepBody, wantedStance } from "./stance";

const DT = 1 / 60;

describe("stances", () => {
  it("toggles, and goes straight from one to another", () => {
    expect(wantedStance("stand", "crouch")).toBe("crouch");
    expect(wantedStance("crouch", "crouch")).toBe("stand");
    expect(wantedStance("crouch", "lie")).toBe("lie");
    expect(wantedStance("sit", "up")).toBe("stand");
  });
  it("won't stand up into a ceiling, but rises as far as it can", () => {
    const lying = { ...standing(0), stance: "lie" as const };
    expect(changeStance(lying, "stand", () => true).stance).toBe("stand");
    expect(changeStance(lying, "stand", (h) => h < 1.5).stance).toBe("crouch");
    expect(changeStance(lying, "stand", () => false).stance).toBe("lie");
  });
  it("is slower the lower you are", () => {
    expect(paceOf("lie", true)).toBeLessThan(paceOf("crouch", false));
    expect(paceOf("crouch", true)).toBeLessThan(paceOf("stand", false));
    expect(paceOf("sit", true)).toBe(0);
  });
});

describe("jumping", () => {
  it("goes up about knee height, comes down once and lands on the floor", () => {
    let b = jump(standing(2));
    let top = 0;
    let landings = 0;
    for (let i = 0; i < 120; i++) {
      b = stepBody(b, 2, DT);
      top = Math.max(top, b.y);
      if (b.impact) landings++;
    }
    expect(top - 2).toBeGreaterThan(0.5);
    expect(top - 2).toBeLessThan(0.8);
    expect(landings).toBe(1);
    expect(b).toMatchObject({ y: 2, isAloft: false });
  });
  it("only works from standing on the ground", () => {
    const up = jump(standing(0));
    expect(jump(up)).toBe(up);
    const low = { ...standing(0), stance: "crouch" as const };
    expect(jump(low)).toBe(low);
  });
  it("steps down small drops and falls off big ones", () => {
    expect(stepBody(standing(1), 0.6, DT)).toMatchObject({ y: 0.6, isAloft: false });
    expect(stepBody(standing(5), 0, DT).isAloft).toBe(true);
  });
});
