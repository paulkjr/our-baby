import { describe, expect, it } from "vitest";
import { newBottle, updateEvent, type Meta } from "./events";
import { applyAnswer, applyDelta, emptyCopy, overlay, queue, type Delta, type Pending, type ServerCopy } from "./log-sync";
import { HOUR } from "./time";
import type { Baby, BabyEvent } from "./types";

const NOW = Date.UTC(2026, 11, 8, 15, 0);
const meta = (id: string, by = "p-me"): Meta => ({ id, babyId: "baby-x", by, now: NOW - HOUR });
const bottle = (id: string, ml = 120, by = "p-me") => newBottle(meta(id, by), NOW - 2 * HOUR, ml, "formula");
const BABY: Baby = { id: "baby-x", name: "Mila", birthAt: new Date(NOW - 30 * 24 * HOUR).toISOString(), birthWeightG: null, birthLengthCm: null };

function copy(events: BabyEvent[] = [], extra: Partial<ServerCopy> = {}): ServerCopy {
  return { ...emptyCopy("p-me"), epoch: "e1", seq: 5, loaded: true, baby: BABY, events, ...extra };
}
const delta = (extra: Partial<Delta> = {}): Delta => ({ epoch: "e1", seq: 6, full: false, events: [], items: [], people: [], ...extra });
const edit = (e: BabyEvent, ml: number) =>
  updateEvent([e], e.id, (x) => (x.type === "bottle" ? { ...x, detail: { ...x.detail, amountMl: ml } } : x), "p-me", NOW)[0];

describe("shared log on the phone", () => {
  it("shows the server's copy with this phone's unsent changes on top", () => {
    const a = bottle("a");
    const b = bottle("b");
    const server = copy([a]);
    expect(overlay(server, new Map()).events).toBe(server.events);

    const a2 = edit(a, 150);
    const pending = new Map<string, Pending>([
      ["event:a", { kind: "event", id: "a", data: a2, base: 1 }],
      ["event:b", { kind: "event", id: "b", data: b, base: null }],
      ["baby:baby", { kind: "baby", id: "baby", data: { ...BABY, name: "Mila Rose" } }],
    ]);
    const v = overlay(server, pending);
    expect(v.events).toEqual([a2, b]);
    expect(v.baby?.name).toBe("Mila Rose");
  });

  it("queues each change with the server version it was first made from", () => {
    const a = bottle("a");
    const server = copy([a]);
    const before = overlay(server, new Map());
    const n = bottle("n");
    let pending = queue(new Map(), server, before, { ...before, events: [edit(a, 150), n] });
    expect(pending.get("event:a")).toMatchObject({ base: a.version });
    expect(pending.get("event:n")).toMatchObject({ base: null });

    // Edited again before it was sent: still based on what the server had.
    const mid = overlay(server, pending);
    const again = edit(mid.events[0], 180);
    pending = queue(pending, server, mid, { ...mid, events: [again, mid.events[1]] });
    expect(pending.get("event:a")).toMatchObject({ base: a.version, data: again });
    expect(pending.size).toBe(2);
  });

  it("forgets a change once the server took it, unless it was edited again meanwhile", () => {
    const a = bottle("a");
    const b = bottle("b");
    const server = copy([a]);
    const pa: Pending = { kind: "event", id: "a", data: edit(a, 150), base: a.version };
    const pb: Pending = { kind: "event", id: "b", data: b, base: null };
    const sent = [pa, pb];
    const later: Pending = { ...pb, data: edit(b, 90) };
    const pending = new Map<string, Pending>([
      ["event:a", pa],
      ["event:b", later],
    ]);
    const storedB = { ...b, version: 1 };
    const r = applyAnswer(
      server,
      pending,
      sent,
      [
        { kind: "event", id: "a", status: "ok", current: pa.data },
        { kind: "event", id: "b", status: "ok", current: storedB },
      ],
      delta(),
    );
    expect(r.pending.has("event:a")).toBe(false);
    expect(r.pending.get("event:b")).toMatchObject({ base: 1, data: later.data });
    expect(r.server.events.map((e) => e.id)).toEqual(["a", "b"]);
    expect(r.server.seq).toBe(6);
    expect(r.notices).toEqual([]);
  });

  it("gives way to the server on a conflict or a refusal, and says why", () => {
    const a = bottle("a");
    const theirs = { ...edit(a, 200), version: a.version + 1, updatedBy: "p-abuela" };
    const server = copy([a]);
    const pa: Pending = { kind: "event", id: "a", data: edit(a, 150), base: a.version };
    const pn: Pending = { kind: "event", id: "n", data: bottle("n"), base: null };
    const r = applyAnswer(
      { ...server, events: [a, pn.data] },
      new Map([
        ["event:a", pa],
        ["event:n", pn],
      ]),
      [pa, pn],
      [
        { kind: "event", id: "a", status: "conflict", reason: "Someone changed this entry on another phone. Their version was kept.", current: theirs },
        { kind: "event", id: "n", status: "refused", reason: "Viewers can see the log but not change it.", current: null },
      ],
      delta(),
    );
    expect(r.pending.size).toBe(0);
    expect(r.server.events).toEqual([theirs]);
    expect(overlay(r.server, r.pending).events).toEqual([theirs]);
    expect(r.notices).toHaveLength(2);
  });

  it("takes the server's baby (its own id) once the details are saved", () => {
    const server = copy([], { baby: null });
    const mine: Pending = { kind: "baby", id: "baby", data: { ...BABY, id: "new" } };
    const r = applyAnswer(server, new Map([["baby:baby", mine]]), [mine], [{ kind: "baby", id: "baby-x", status: "ok", current: BABY }], delta({ baby: BABY }));
    expect(r.pending.size).toBe(0);
    expect(overlay(r.server, r.pending).baby?.id).toBe("baby-x");
  });

  it("lays a full answer over everything and a partial one over what changed", () => {
    const a = bottle("a");
    const b = bottle("b");
    const server = copy([a, b]);
    const a2 = { ...edit(a, 150), version: a.version + 1 };
    const c = bottle("c", 60, "p-abuela");
    const part = applyDelta(server, delta({ events: [a2, c], people: [{ id: "p-abuela", name: "Abuela", tone: "walnut" }] }));
    expect(part.events).toEqual([a2, b, c]);
    expect(part.people.map((p) => p.name)).toEqual(["Abuela"]);
    expect(part.baby).toBe(BABY);

    const full = applyDelta(server, delta({ full: true, epoch: "e2", seq: 2, baby: BABY, events: [c] }));
    expect(full).toMatchObject({ epoch: "e2", seq: 2, loaded: true, events: [c] });
  });
});

describe("demo mode on the phone", () => {
  it("knows the log is the demo from the server's answer, and drops the flag after a fresh start", () => {
    const s = applyDelta(copy(), delta({ demo: true }));
    expect(s.demo).toBe(true);
    expect(applyDelta(s, delta({ full: true, epoch: "e2", baby: null })).demo).toBe(false);
  });

  it("says a repeated reason once", () => {
    const a = bottle("a");
    const b = bottle("b");
    const sent: Pending[] = [
      { kind: "event", id: "a", data: a, base: null },
      { kind: "event", id: "b", data: b, base: null },
    ];
    const reason = "Our Baby was started fresh.";
    const r = applyAnswer(
      copy(),
      new Map(sent.map((p) => [`event:${p.id}`, p])),
      sent,
      sent.map((p) => ({ kind: "event" as const, id: p.id, status: "refused" as const, reason, current: null })),
      delta({ full: true, epoch: "e2", baby: null }),
    );
    expect(r.notices).toEqual([reason]);
    expect(r.pending.size).toBe(0);
    expect(r.server.events).toEqual([]);
  });
});
