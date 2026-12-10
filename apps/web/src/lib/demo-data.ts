// Realistic demo data for a ~4½-month-old, generated relative to "now" from a
// fixed seed. The birth date is computed, never a real date (plan §11 Q9).

import type { AppState, BabyEvent, DiaperColor, DiaperConsistency, DiaperKind, Parent, Side } from "./types";
import { breastSegmentsFromMinutes, inferSleepKind, newBottle, newBreastfeed, newDiaper, newSleep, other, type Meta } from "./events";
import { mulberry32 } from "./prng";
import { addDays, atTime, iso, MIN, ms, startOfDay } from "./time";
import { DEFAULT_PREFS } from "./units";

// Additive fields (prefs, birth measurements) are filled in on read by the store,
// so older saved data keeps working without a schema bump.
export const SCHEMA = 1;
export const BABY_ID = "baby-1";
export const ALEX = "p-alex";
export const SAM = "p-sam";

export const DEMO_PARENTS: Parent[] = [
  { id: ALEX, name: "Alex", tone: "forest" },
  { id: SAM, name: "Sam", tone: "walnut" },
];

const NOTES = [
  "Ate well",
  "A bit fussy beforehand",
  "Fell asleep in the carrier",
  "Swaddled in the crib",
  "Spit up a little",
  "Pram walk",
  "Lots of smiles after",
  "Took a while to settle",
];

const DAYS = 8; // today plus the 7 days before it

/** Demo birth measurements, canonical units. */
export const DEMO_BIRTH = { weightG: 3420, lengthCm: 51 };

export function createDemoState(nowMs: number): AppState {
  const now = Math.floor(nowMs / MIN) * MIN;
  const today = startOfDay(now);
  const rand = mulberry32(20260720);
  const jitter = (minutes: number) => Math.round((rand() * 2 - 1) * minutes) * MIN;
  const between = (a: number, b: number) => (a + Math.round(rand() * (b - a))) * MIN;
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
  const anyone = () => (rand() < 0.5 ? ALEX : SAM);
  const maybeNote = () => (rand() < 0.12 ? pick(NOTES) : "");

  let n = 0;
  const meta = (at: number, by: string): Meta => ({
    id: `demo-${String(++n).padStart(4, "0")}`,
    babyId: BABY_ID,
    by,
    now: at,
    source: "demo",
    note: maybeNote(),
  });

  const all: BabyEvent[] = [];
  let lastSide: Side = "R";

  const bottle = (at: number, by: string, min: number, max: number) => {
    const amount = Math.round((min + rand() * (max - min)) / 10) * 10;
    all.push(newBottle(meta(at, by), at, amount, rand() < 0.75 ? "formula" : "breast_milk"));
  };
  const breast = (at: number) => {
    const first = other(lastSide);
    const singleSide = rand() < 0.35;
    const segs = breastSegmentsFromMinutes(at, first, 8 + Math.round(rand() * 6), singleSide ? 0 : 5 + Math.round(rand() * 6));
    lastSide = segs[segs.length - 1].side;
    all.push(newBreastfeed(meta(at, SAM), segs));
  };
  const sleep = (start: number, end: number) => {
    all.push(newSleep(meta(start, anyone()), start, end, inferSleepKind(start)));
  };
  const diaper = (at: number, kind: DiaperKind, by = anyone()) => {
    const dirty = kind !== "wet";
    all.push(
      newDiaper(meta(at, by), at, kind, {
        color: dirty ? pick<DiaperColor>(["yellow", "yellow", "green", "brown"]) : null,
        consistency: dirty ? pick<DiaperConsistency>(["soft", "soft", "runny"]) : null,
        rash: rand() < 0.04,
      }),
    );
  };

  const firstDay = addDays(today, -(DAYS - 1));
  const wakes = Array.from({ length: DAYS + 1 }, (_, i) => atTime(addDays(firstDay, i), 6, 35) + jitter(15));

  for (let i = 0; i < DAYS; i++) {
    const day = addDays(firstDay, i);
    const wake = wakes[i];

    diaper(wake + 4 * MIN, "wet");
    breast(wake + 10 * MIN);

    const nap1s = wake + between(100, 125);
    const nap1e = nap1s + between(55, 95);
    sleep(nap1s, nap1e);
    diaper(nap1e + 6 * MIN, "wet");
    bottle(nap1e + 12 * MIN, anyone(), 150, 180);
    if (rand() < 0.75) diaper(nap1e + between(40, 75), rand() < 0.25 ? "both" : "dirty");

    const nap2s = nap1e + between(110, 130);
    const nap2e = nap2s + between(60, 100);
    sleep(nap2s, nap2e);
    diaper(nap2e + 5 * MIN, "wet");
    if (rand() < 0.5) breast(nap2e + 12 * MIN);
    else bottle(nap2e + 12 * MIN, anyone(), 150, 180);

    const nap3s = nap2e + between(115, 135);
    let afternoonFeed: number;
    if (nap3s < atTime(day, 17, 30)) {
      const nap3e = nap3s + between(30, 45);
      sleep(nap3s, nap3e);
      afternoonFeed = nap3e + 10 * MIN;
    } else {
      afternoonFeed = nap2e + between(150, 170);
    }
    bottle(afternoonFeed, anyone(), 150, 180);
    diaper(afternoonFeed + between(20, 40), rand() < 0.3 ? "dirty" : "wet");

    const bedFeed = atTime(day, 18, 50) + jitter(10);
    diaper(bedFeed - 10 * MIN, "wet");
    breast(bedFeed);
    const bed = bedFeed + between(20, 35);

    const n1 = atTime(day, 23, 20) + jitter(25);
    sleep(bed, n1);
    if (rand() < 0.6) diaper(n1 + 3 * MIN, "wet", ALEX);
    bottle(n1 + 6 * MIN, ALEX, 120, 150);
    const s2 = n1 + between(24, 36);

    const n2 = atTime(addDays(day, 1), 3, 45) + jitter(30);
    sleep(s2, n2);
    breast(n2 + 4 * MIN);
    const s3 = n2 + between(22, 32);
    sleep(s3, wakes[i + 1]);
  }

  // Keep only what has happened by now. A sleep in progress becomes a running timer.
  const events: BabyEvent[] = [];
  for (const e of all) {
    const start = ms(e.startAt);
    if (start > now) continue;
    if (e.endAt === null) {
      events.push(e);
      continue;
    }
    if (ms(e.endAt) <= now) {
      events.push(e);
      continue;
    }
    if (e.type === "sleep") events.push({ ...e, endAt: null });
    // An in-progress breastfeed is dropped rather than left running.
  }

  return {
    schema: SCHEMA,
    baby: {
      id: BABY_ID,
      name: "Mila",
      birthAt: iso(atTime(addDays(today, -(19 * 7 + 3)), 10, 42)),
      birthWeightG: DEMO_BIRTH.weightG,
      birthLengthCm: DEMO_BIRTH.lengthCm,
    },
    parents: DEMO_PARENTS,
    currentParentId: ALEX,
    events,
    items: [],
    theme: "light",
    prefs: { ...DEFAULT_PREFS },
  };
}
