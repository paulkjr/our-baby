import { describe, expect, it } from "vitest";
import { BACKUP_VERSION, describeBackup, makeBackup, mergeBackup, parseBackup, replaceWithBackup, type Backup } from "./backup";
import { createDemoState } from "./demo-data";
import { newBottle, newDiaper, newSleep, startSleep, type Meta } from "./events";
import { HOUR, MIN } from "./time";
import type { AppState, BabyEvent } from "./types";

const NOW = Date.UTC(2026, 11, 8, 15, 0);
const meta = (id: string, now = NOW - HOUR, extra: Partial<Meta> = {}): Meta => ({ id, babyId: "baby-1", by: "p-me", now, ...extra });

/** A device with no demo week: just what the test puts in. */
function device(events: BabyEvent[] = [], extra: Partial<AppState> = {}): AppState {
  const demo = createDemoState(NOW);
  return { ...demo, events, items: [], parents: [{ id: "p-me", name: "Me", tone: "forest" }], currentParentId: "p-me", ...extra };
}

/** What a file from another device would hold, read back the way an import reads it. */
function viaFile(s: AppState): Backup {
  const r = parseBackup(JSON.stringify(makeBackup(s, NOW)));
  if (!r.ok) throw new Error(r.error);
  return r.backup;
}

const bottle = (id: string, ml = 120) => newBottle(meta(id), NOW - 2 * HOUR, ml, "formula");

describe("backup files", () => {
  it("round-trips: export, read back, replace", () => {
    const demo = createDemoState(NOW);
    const from: AppState = {
      ...demo,
      items: [
        {
          id: "c-1",
          babyId: demo.baby.id,
          kind: "vaccination",
          title: "2-month shots",
          startAt: new Date(NOW + 24 * HOUR).toISOString(),
          endAt: null,
          allDay: true,
          location: "Clinic",
          note: "",
          createdBy: demo.currentParentId,
          updatedBy: demo.currentParentId,
          createdAt: new Date(NOW).toISOString(),
          updatedAt: new Date(NOW).toISOString(),
          version: 1,
          deletedAt: null,
        },
      ],
    };
    const r = parseBackup(JSON.stringify(makeBackup(from, NOW)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.skipped).toBe(0);
    expect(r.backup.events).toEqual(from.events);
    expect(r.backup.items).toEqual(from.items);
    expect(r.backup.baby).toEqual(from.baby);

    // Another device with its own theme, units and person.
    const other = device([bottle("x-1")], { theme: "night", prefs: { ...from.prefs, volume: "floz" } });
    const { state } = replaceWithBackup(other, r.backup);
    expect(state.events).toEqual(from.events);
    expect(state.items).toEqual(from.items);
    expect(state.baby).toEqual(from.baby);
    expect(state.theme).toBe("night");
    expect(state.prefs.volume).toBe("floz");
    expect(state.currentParentId).toBe("p-me");
    // Both name lists, so entries from either side still show who logged them.
    expect(state.parents.map((p) => p.id).sort()).toEqual([...from.parents.map((p) => p.id), "p-me"].sort());
    expect(describeBackup(r.backup)).toMatchObject({ babyName: from.baby.name, plans: 1 });
  });

  it("merges entry by entry: new ones added, the newer edit wins, deletions carry over", () => {
    const a = bottle("a");
    const b = bottle("b");
    const c = bottle("c");
    const here = device([a, { ...b, version: 3, updatedAt: new Date(NOW).toISOString(), detail: { ...b.detail, amountMl: 150 } }, c]);
    const there = device([
      { ...a, version: 2, detail: { ...a.detail, amountMl: 90 } }, // edited there: wins
      { ...b, version: 2, detail: { ...b.detail, amountMl: 60 } }, // older than here: loses
      { ...c, version: 2, deletedAt: new Date(NOW).toISOString() }, // deleted there
      newDiaper(meta("d"), NOW - HOUR, "wet"), // new
    ]);
    const r = mergeBackup(here, viaFile(there));
    const byId = new Map(r.state.events.map((e) => [e.id, e]));
    expect(r.added).toBe(1);
    expect(r.updated).toBe(2);
    expect(byId.get("a")).toMatchObject({ version: 2, detail: { amountMl: 90 } });
    expect(byId.get("b")).toMatchObject({ version: 3, detail: { amountMl: 150 } });
    expect(byId.get("c")?.deletedAt).not.toBeNull();
    expect(byId.has("d")).toBe(true);

    // The same file again changes nothing.
    const again = mergeBackup(r.state, viaFile(there));
    expect(again.added + again.updated).toBe(0);
  });

  it("leaves the file's demo entries out of a merge, but not out of a replace", () => {
    const file = viaFile(createDemoState(NOW - 3 * HOUR));
    const demoCount = file.events.filter((e) => e.source === "demo" && e.deletedAt === null).length;
    expect(demoCount).toBeGreaterThan(50);
    expect(describeBackup(file).demoEntries).toBe(demoCount);

    const merged = mergeBackup(device([bottle("mine")]), file);
    expect(merged.added).toBe(0);
    expect(merged.left).toBe(demoCount);
    expect(merged.state.events.map((e) => e.id)).toEqual(["mine"]);

    expect(replaceWithBackup(device(), file).state.events).toHaveLength(file.events.length);
  });

  it("keeps one running timer of each kind", () => {
    const mine = startSleep([], meta("sleep-here", NOW - 30 * MIN), "nap")[0];
    const theirs = startSleep([], meta("sleep-there", NOW - 40 * MIN), "nap")[0];

    // Already running here: the file's running sleep is left out.
    const r = mergeBackup(device([mine]), viaFile(device([theirs])));
    expect(r.left).toBe(1);
    expect(r.state.events.map((e) => e.id)).toEqual(["sleep-here"]);

    // Nothing running here: it comes in.
    const ended = newSleep(meta("old"), NOW - 5 * HOUR, NOW - 4 * HOUR, "nap");
    expect(mergeBackup(device([ended]), viaFile(device([theirs]))).added).toBe(1);

    // A file with two running sleeps keeps the latest-started one.
    const two = parseBackup(JSON.stringify(makeBackup(device([theirs, mine]), NOW)));
    expect(two.ok && two.backup.events.map((e) => e.id)).toEqual(["sleep-here"]);
    expect(two.ok && two.skipped).toBe(1);
  });

  it("skips and counts damaged lines, and keeps only known fields", () => {
    const good = bottle("good");
    const file = JSON.parse(JSON.stringify(makeBackup(device([good]), NOW)));
    file.events.push(
      { ...good, id: "too-big", detail: { amountMl: 9999, content: "formula" } },
      { ...good, id: "bad-date", startAt: "yesterday" },
      { ...good, id: "bad-type", type: "snack" },
      { ...good, id: "ends-first", type: "sleep", detail: { kind: "nap" }, endAt: new Date(NOW - 3 * HOUR).toISOString() },
      "not an entry",
      { ...good, version: 0 },
    );
    file.events[0].extra = "<script>";
    const r = parseBackup(JSON.stringify(file));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.skipped).toBe(6);
    expect(r.backup.events).toHaveLength(1);
    expect(r.backup.events[0]).toEqual(good);
    expect("extra" in r.backup.events[0]).toBe(false);

    // Merged entries take this device's baby.
    const merged = mergeBackup(device([], { baby: { ...device().baby, id: "baby-here" } }), r.backup);
    expect(merged.state.events[0].babyId).toBe("baby-here");
  });

  it("refuses files that aren't ours or come from a newer app", () => {
    const file = makeBackup(device(), NOW);
    expect(parseBackup("not json").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ ...file, format: "something-else" })).ok).toBe(false);
    expect(parseBackup(JSON.stringify({ ...file, baby: null })).ok).toBe(false);
    const newer = parseBackup(JSON.stringify({ ...file, version: BACKUP_VERSION + 1 }));
    expect(newer.ok).toBe(false);
    expect(!newer.ok && newer.error).toMatch(/newer version/);
  });
});
