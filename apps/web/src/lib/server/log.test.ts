import { afterEach, describe, expect, it } from "vitest";
import { createAuth, type Auth } from "./auth/core";
import { createLog, RESET_REASON, type Actor, type Change } from "./log";
import { newBottle, newSleep, stopTimer, softDelete, updateEvent, type Meta } from "../events";
import { createDemoState } from "../demo-data";
import type { BabyEvent } from "../types";

const NOW = Date.UTC(2026, 11, 8, 15, 0);
const HOUR = 3600_000;
const DAD: Actor = { id: "u-dad", role: "parent" };
const ABUELA: Actor = { id: "u-abuela", role: "caregiver" };
const VIEWER: Actor = { id: "u-view", role: "viewer" };

let auth: Auth | null = null;
function setup() {
  const a = createAuth({ path: ":memory:", cost: 1024 });
  auth = a;
  const log = createLog(a.db, {
    members: () => [
      { id: DAD.id, displayName: "Alex", role: "parent" },
      { id: ABUELA.id, displayName: "Abuela", role: "caregiver" },
      { id: VIEWER.id, displayName: "Tía", role: "viewer" },
    ],
  });
  return log;
}
afterEach(() => {
  auth?.close();
  auth = null;
});

const BABY = { id: "baby-1", name: "Mila", birthAt: "2026-07-20T10:42:00.000Z", birthWeightG: null, birthLengthCm: null };
const meta = (id: string, by: string, now = NOW - HOUR): Meta => ({ id, babyId: "whatever", by, now });
const ev = (kind: "event", data: BabyEvent, base: number | null = null): Change => ({ kind, data, base });

function ready() {
  const log = setup();
  expect(log.apply(DAD, [{ kind: "baby", data: BABY }])[0].status).toBe("ok");
  return log;
}

describe("shared log", () => {
  it("needs the baby's details first, from a parent, with the server's own baby id", () => {
    const log = setup();
    const bottle = newBottle(meta("b1", DAD.id), NOW - HOUR, 120, "formula");
    expect(log.apply(DAD, [ev("event", bottle)])[0]).toMatchObject({ status: "refused" });
    expect(log.apply(ABUELA, [{ kind: "baby", data: BABY }])[0]).toMatchObject({ status: "refused" });

    const [r] = log.apply(DAD, [{ kind: "baby", data: BABY }]);
    expect(r.status).toBe("ok");
    expect(r.current?.id).not.toBe("baby-1");
    expect(log.pull(0, null).baby).toMatchObject({ name: "Mila", birthAt: BABY.birthAt });

    const [e] = log.apply(DAD, [ev("event", bottle)]);
    expect(e).toMatchObject({ status: "ok", current: { babyId: r.current!.id } });
  });

  it("stores a change once, refuses one based on an old copy, and accepts the same change sent twice", () => {
    const log = ready();
    const bottle = newBottle(meta("b1", DAD.id), NOW - HOUR, 120, "formula");
    expect(log.apply(DAD, [ev("event", bottle)])[0].status).toBe("ok");

    // The answer was lost and the phone sends it again.
    const again = log.apply(DAD, [ev("event", bottle)]);
    expect(again[0].status).toBe("ok");

    // Abuela edits it (based on version 1), then Dad's phone sends an edit also based on version 1.
    const hers = updateEvent([bottle], "b1", (e) => ({ ...e, note: "Abuela's note" }), ABUELA.id, NOW)[0];
    expect(log.apply(ABUELA, [ev("event", hers, 1)])[0].status).toBe("ok");
    const his = updateEvent([bottle], "b1", (e) => ({ ...e, note: "Dad's note" }), DAD.id, NOW)[0];
    const [c] = log.apply(DAD, [ev("event", his, 1)]);
    expect(c).toMatchObject({ status: "conflict", current: { note: "Abuela's note", updatedBy: ABUELA.id } });

    // A new entry the phone never heard back about, edited before it could resend: still saved.
    const own = newBottle(meta("b2", DAD.id), NOW - HOUR, 90, "formula");
    log.apply(DAD, [ev("event", own)]);
    const edited = updateEvent([own], "b2", (e) => ({ ...e, note: "edited" }), DAD.id, NOW)[0];
    expect(log.apply(DAD, [ev("event", edited, null)])[0]).toMatchObject({ status: "ok", current: { note: "edited", version: 2 } });
  });

  it("keeps who made an entry, and names the sender as the one who changed it", () => {
    const log = ready();
    const forged = { ...newBottle(meta("b1", "someone-else"), NOW - HOUR, 120, "formula") };
    const [r] = log.apply(ABUELA, [ev("event", forged)]);
    expect(r.current).toMatchObject({ createdBy: ABUELA.id, updatedBy: ABUELA.id });

    const edit = { ...(r.current as BabyEvent), note: "x", version: 2, createdBy: DAD.id, updatedBy: DAD.id };
    const [r2] = log.apply(ABUELA, [ev("event", edit, 1)]);
    expect(r2.current).toMatchObject({ createdBy: ABUELA.id, updatedBy: ABUELA.id, note: "x" });
  });

  it("lets caregivers log and edit, but only a parent deletes someone else's entry; viewers change nothing", () => {
    const log = ready();
    const dads = newBottle(meta("b1", DAD.id), NOW - HOUR, 120, "formula");
    const hers = newBottle(meta("b2", ABUELA.id), NOW - HOUR, 100, "formula");
    log.apply(DAD, [ev("event", dads)]);
    log.apply(ABUELA, [ev("event", hers)]);

    const delDads = softDelete([dads], "b1", ABUELA.id, NOW)[0];
    expect(log.apply(ABUELA, [ev("event", delDads, 1)])[0]).toMatchObject({ status: "refused", current: { deletedAt: null } });
    const delHers = softDelete([hers], "b2", ABUELA.id, NOW)[0];
    expect(log.apply(ABUELA, [ev("event", delHers, 1)])[0].status).toBe("ok");
    expect(log.apply(DAD, [ev("event", softDelete([dads], "b1", DAD.id, NOW)[0], 1)])[0].status).toBe("ok");

    // Abuela stops the nap Dad started.
    const nap = newSleep({ ...meta("s1", DAD.id), source: "timer" }, NOW - HOUR, null, "nap");
    log.apply(DAD, [ev("event", nap)]);
    const stopped = stopTimer([nap], "s1", ABUELA.id, NOW)[0];
    expect(log.apply(ABUELA, [ev("event", stopped, 1)])[0]).toMatchObject({ status: "ok", current: { createdBy: DAD.id, updatedBy: ABUELA.id } });

    expect(log.apply(VIEWER, [ev("event", newBottle(meta("b3", VIEWER.id), NOW, 60, "formula"))])[0].status).toBe("refused");
  });

  it("keeps one running sleep, and a stale phone can't re-open one that was stopped", () => {
    const log = ready();
    const mine = newSleep({ ...meta("s1", DAD.id), source: "timer" }, NOW - HOUR, null, "nap");
    expect(log.apply(DAD, [ev("event", mine)])[0].status).toBe("ok");
    const hers = newSleep({ ...meta("s2", ABUELA.id), source: "timer" }, NOW - 50 * 60_000, null, "nap");
    const [c] = log.apply(ABUELA, [ev("event", hers)]);
    expect(c).toMatchObject({ status: "conflict", current: null });
    expect(c.status !== "ok" && c.reason).toMatch(/Alex already has a sleep timer running/);

    // Abuela stops it; Dad's phone, offline, then sends a note edit of the running copy.
    log.apply(ABUELA, [ev("event", stopTimer([mine], "s1", ABUELA.id, NOW)[0], 1)]);
    const stale = updateEvent([mine], "s1", (e) => ({ ...e, note: "asleep in the car" }), DAD.id, NOW)[0];
    expect(log.apply(DAD, [ev("event", stale, 1)])[0]).toMatchObject({ status: "conflict", current: { endAt: expect.any(String) } });

    // Now a new one can start.
    expect(log.apply(ABUELA, [ev("event", hers)])[0].status).toBe("ok");
  });

  it("answers with what changed since a seq, or everything when the phone is lost", () => {
    const log = ready();
    const first = log.pull(0, null);
    expect(first.full).toBe(true);
    expect(first.people.map((p) => p.name)).toEqual(["Alex", "Abuela", "Tía"]);

    log.apply(DAD, [ev("event", newBottle(meta("b1", DAD.id), NOW - HOUR, 120, "formula"))]);
    const d = log.pull(first.seq, first.epoch);
    expect(d.full).toBe(false);
    expect(d.events.map((e) => e.id)).toEqual(["b1"]);
    expect("baby" in d).toBe(false);
    expect(log.pull(d.seq, d.epoch).events).toEqual([]);

    expect(log.pull(d.seq + 50, d.epoch).full).toBe(true);
    expect(log.pull(d.seq, "another-database").full).toBe(true);
  });

  it("imports a backup: real entries and their names come in, demo entries and caregivers don't", () => {
    const log = ready();
    const demo = createDemoState(NOW);
    const real = newBottle(meta("r1", "p-sam"), NOW - 2 * HOUR, 140, "breast_milk");
    const input = { baby: null, parents: demo.parents, events: [...demo.events, real], items: [] };

    expect(log.importLog(ABUELA, input)).toMatchObject({ ok: false, status: 403 });
    const r = log.importLog(DAD, input);
    expect(r).toMatchObject({ ok: true, added: 1, updated: 0 });
    expect(r.ok && r.skipped).toBe(demo.events.length);

    const all = log.pull(0, null);
    expect(all.events.map((e) => e.id)).toEqual(["r1"]);
    expect(all.events[0].createdBy).toBe("p-sam");
    // Sam (from before accounts) is named; Alex's demo id logged nothing real here.
    expect(all.people.map((p) => p.name)).toEqual(["Alex", "Abuela", "Tía", "Sam"]);

    // The same file again changes nothing.
    expect(log.importLog(DAD, input)).toMatchObject({ ok: true, added: 0, updated: 0 });
  });
});

describe("demo mode", () => {
  it("fills an empty log with a sample baby and a week of entries, for a parent only", () => {
    const log = setup();
    expect(log.startDemo(ABUELA, NOW)).toMatchObject({ ok: false, status: 403 });
    expect(log.pull(0, null).demo).toBe(false);

    expect(log.startDemo(DAD, NOW)).toEqual({ ok: true });
    const d = log.pull(0, null);
    expect(d.demo).toBe(true);
    expect(d.baby).toMatchObject({ name: "Mila" });
    expect(d.events.length).toBeGreaterThan(20);
    expect(d.events.every((e) => e.source === "demo" && e.babyId === d.baby!.id)).toBe(true);
    // The parent who started it stands in for the sample's "Alex"; the other parent is a name.
    expect(d.events.some((e) => e.createdBy === DAD.id)).toBe(true);
    expect(d.people.map((p) => p.name)).toEqual(["Alex", "Abuela", "Tía", "Sam"]);

    // Everyone can practise on it like a real log.
    const bottle = newBottle(meta("b1", ABUELA.id), NOW - HOUR, 90, "formula");
    expect(log.apply(ABUELA, [ev("event", bottle)])[0].status).toBe("ok");
    // Not twice, and never over a real baby.
    expect(log.startDemo(DAD, NOW)).toMatchObject({ ok: false, status: 409 });
    expect(ready().startDemo(DAD, NOW)).toMatchObject({ ok: false, status: 409 });
  });

  it("leaves no sample sleep running, whatever the time of day it starts", () => {
    for (const hour of [1, 4, 9, 13, 15, 19, 22]) {
      const at = new Date(2026, 11, 8, hour, 20).getTime();
      const log = setup();
      log.startDemo(DAD, at);
      const events = log.pull(0, null).events;
      expect(events.filter((e) => e.endAt === null)).toEqual([]);
      expect(events.every((e) => Date.parse(e.endAt!) <= at)).toBe(true);
      auth?.close();
      auth = null;
    }
  });

  it("starts for real: the whole log goes for everyone, and older changes from phones are refused", () => {
    const log = setup();
    expect(log.endDemo(DAD)).toMatchObject({ ok: false, status: 409 });
    log.startDemo(DAD, NOW);
    log.apply(DAD, [{ kind: "item", data: { id: "x" }, base: null }]);
    const before = log.pull(0, null);
    expect(log.endDemo(ABUELA)).toMatchObject({ ok: false, status: 403 });

    expect(log.endDemo(DAD)).toEqual({ ok: true });
    const after = log.pull(before.seq, before.epoch);
    expect(after).toMatchObject({ full: true, demo: false, baby: null, events: [], items: [] });
    expect(after.epoch).not.toBe(before.epoch);
    expect(after.people.map((p) => p.name)).toEqual(["Alex", "Abuela", "Tía"]);

    // Abuela's phone was offline with a demo entry: it never lands in the real log.
    const late = newBottle(meta("late", ABUELA.id), NOW - HOUR, 60, "formula");
    expect(log.apply(DAD, [{ kind: "baby", data: BABY }], before.epoch)[0]).toMatchObject({ status: "refused", reason: RESET_REASON });
    expect(log.apply(ABUELA, [ev("event", late)], before.epoch)[0]).toMatchObject({ id: "late", status: "refused", reason: RESET_REASON });
    expect(log.pull(0, null).events).toEqual([]);

    // Phones that heard about the fresh start carry on as usual.
    expect(log.apply(DAD, [{ kind: "baby", data: BABY }], after.epoch)[0].status).toBe("ok");
    expect(log.apply(ABUELA, [ev("event", late)], after.epoch)[0].status).toBe("ok");
    expect(log.pull(0, null).demo).toBe(false);
  });
});
