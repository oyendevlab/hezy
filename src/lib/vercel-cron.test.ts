import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MORNING_HOURS } from "./push-plan";

type Cron = { path: string; schedule: string };

const config = JSON.parse(
  readFileSync(join(process.cwd(), "vercel.json"), "utf8"),
) as { crons: Cron[] };

/** Pelan Hobby Vercel: setiap cron mesti sekali sehari (minit dan jam tetap). */
describe("vercel.json crons", () => {
  it.each(config.crons)("$path berjalan sekali sehari", ({ schedule }) => {
    const [minute, hour, dom, month, dow] = schedule.split(" ");
    expect(minute).toMatch(/^\d+$/);
    expect(hour).toMatch(/^\d+$/);
    expect([dom, month, dow]).toEqual(["*", "*", "*"]);
  });

  it("/api/push/check jatuh dalam tetingkap ringkasan pagi (MYT, Hobby boleh lewat ≤ 59 min)", () => {
    const cron = config.crons.find((c) => c.path === "/api/push/check");
    expect(cron).toBeDefined();
    const [, hour] = cron!.schedule.split(" ");
    const myt = (Number(hour) + 8) % 24;
    expect(myt).toBeGreaterThanOrEqual(MORNING_HOURS[0]);
    expect(myt + 1).toBeLessThan(MORNING_HOURS[1]);
  });
});
