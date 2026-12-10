import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureStates } from "@/lib/owlet/fixtures";
import { fingerprint, getOwletLive, getOwletVitals, resetHaMemoForTests } from "./ha";

const NOW = Date.parse("2026-12-07T03:00:00Z");
let dir = "";
let fetchMock: ReturnType<typeof vi.fn>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ourbaby-ha-"));
  process.env.OUR_BABY_STATE_DIR = dir;
  process.env.HA_URL = "https://ha.example.test:8123/";
  process.env.HA_TOKEN = "token-one";
  resetHaMemoForTests();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
  delete process.env.HA_URL;
  delete process.env.HA_TOKEN;
  delete process.env.OUR_BABY_STATE_DIR;
});

describe("HA client safety", () => {
  it("does nothing without a configured address and token", async () => {
    delete process.env.HA_TOKEN;
    expect((await getOwletLive(NOW)).status).toBe("not-configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the token only as a bearer header, with no forwarding headers", async () => {
    fetchMock.mockResolvedValue(json(fixtureStates("charging", NOW)));
    const live = await getOwletLive(NOW);
    expect(live.status).toBe("charging");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://ha.example.test:8123/api/states");
    expect(init.headers.Authorization).toBe("Bearer token-one");
    expect(Object.keys(init.headers).map((k: string) => k.toLowerCase())).not.toContain("x-forwarded-for");
    expect(init.method ?? "GET").toBe("GET");
    // Only the sock's entities come back; never the rest of the house.
    expect(JSON.stringify(live)).not.toContain("kitchen");
  });

  it("stops after one 401 and stays stopped across restarts until the token changes", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 401 }));
    expect((await getOwletLive(NOW)).status).toBe("token-rejected");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const rec = JSON.parse(readFileSync(join(dir, ".ha-token-rejected.json"), "utf8"));
    expect(rec).toMatchObject({ hash: fingerprint("token-one"), status: 401 });
    expect(JSON.stringify(rec)).not.toContain("token-one");

    resetHaMemoForTests(); // simulated restart: only the file remains
    expect((await getOwletLive(NOW + 60_000)).status).toBe("token-rejected");
    expect((await getOwletVitals(NOW - 3_600_000, NOW)).status).toBe("token-rejected");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    process.env.HA_TOKEN = "token-two";
    fetchMock.mockResolvedValue(json(fixtureStates("charging", NOW)));
    expect((await getOwletLive(NOW + 120_000)).status).toBe("charging");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("parallel requests with a bad token cause at most two failed logins", async () => {
    fetchMock.mockImplementation(async () => new Response("", { status: 401 }));
    await Promise.all([
      getOwletLive(NOW),
      getOwletVitals(NOW - 3_600_000, NOW),
      getOwletVitals(NOW - 7_200_000, NOW),
      getOwletLive(NOW),
    ]);
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("treats 403 as blocked (possible IP ban) and stops", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 403 }));
    expect((await getOwletLive(NOW)).status).toBe("blocked");
    expect((await getOwletLive(NOW + 60_000)).status).toBe("blocked");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("resumes when the user deletes the record (e.g. after lifting a ban)", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 403 }));
    await getOwletLive(NOW);
    rmSync(join(dir, ".ha-token-rejected.json"));
    fetchMock.mockResolvedValue(json(fixtureStates("not-worn", NOW)));
    expect((await getOwletLive(NOW + 60_000)).status).toBe("not-worn");
    expect(existsSync(join(dir, ".ha-token-rejected.json"))).toBe(false);
  });

  it("reports an unreachable server with a reason and waits before asking again", async () => {
    const err = Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
    fetchMock.mockRejectedValue(err);
    const a = await getOwletLive(NOW);
    expect(a.status).toBe("unreachable");
    expect(a.detail).toContain("DNS");
    expect(a.heartRate.value).toBeNull();
    await getOwletLive(NOW + 15_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a timeout and a 5xx are 'unreachable', not a rejected token", async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("t"), { name: "TimeoutError" }));
    expect((await getOwletLive(NOW)).detail).toContain("8 seconds");
    resetHaMemoForTests();
    fetchMock.mockResolvedValueOnce(new Response("", { status: 502 }));
    expect((await getOwletLive(NOW)).detail).toContain("502");
    expect(existsSync(join(dir, ".ha-token-rejected.json"))).toBe(false);
  });

  it("shares one request between tabs", async () => {
    fetchMock.mockResolvedValue(json(fixtureStates("live", NOW)));
    await Promise.all([getOwletLive(NOW), getOwletLive(NOW), getOwletLive(NOW)]);
    await getOwletLive(NOW + 5_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks history only for the sock's heart rate and SpO₂", async () => {
    const hr = "sensor.bedroom_owlet_sock_heart_rate";
    const o2 = "sensor.bedroom_owlet_sock_o2_saturation";
    fetchMock.mockResolvedValueOnce(json(fixtureStates("charging", NOW)));
    fetchMock.mockResolvedValueOnce(
      json([
        [{ entity_id: hr, state: "130", last_changed: new Date(NOW - 3_600_000).toISOString() }],
        [{ entity_id: o2, state: "97", last_changed: new Date(NOW - 3_600_000).toISOString() }],
      ]),
    );
    const v = await getOwletVitals(NOW - 3_600_000, NOW, NOW);
    const url = String(fetchMock.mock.calls[1][0]);
    expect(url).toContain("/api/history/period/");
    expect(decodeURIComponent(url)).toContain(`filter_entity_id=${hr},${o2}`);
    expect(url).toContain("minimal_response");
    expect(v.status).toBe("ok");
    expect(v.heartRate).toMatchObject({ avg: 130, min: 130, max: 130 });
    expect(v.coverage).toBeCloseTo(1);
  });
});
