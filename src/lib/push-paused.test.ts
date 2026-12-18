import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  readRecord: vi.fn(),
  saveRecord: vi.fn(),
  allRecords: vi.fn(),
  readCheckStatus: vi.fn(),
  writeCheckStatus: vi.fn(),
  updateRecords: vi.fn(),
  deleteRecord: vi.fn(),
}));
vi.mock("@/lib/push-store", () => store);

import { GET as check } from "@/app/api/push/check/route";
import { POST as subscribe } from "@/app/api/push/subscribe/route";
import { POST as sendTest } from "@/app/api/push/test/route";
import { pushSupport } from "./push-client";
import { PUSH_PAUSED } from "./push-paused";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/hezy-ujian";

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "rahsia");
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "awam");
  vi.stubEnv("VAPID_PRIVATE_KEY", "peribadi");
  Object.values(store).forEach((fn) => fn.mockReset());
});

describe("notifikasi dihentikan sementara", () => {
  it("bendera aktif", () => {
    expect(PUSH_PAUSED).toBe(true);
  });

  it("pelayar melihat status 'paused' (togol langganan disorok)", () => {
    expect(pushSupport()).toBe("paused");
  });

  it("cron semakan: masih perlukan rahsia, kemudian langkau tanpa menyentuh storan", async () => {
    const denied = await check(new Request("https://hezy.my/api/push/check"));
    expect(denied.status).toBe(401);

    const res = await check(
      new Request("https://hezy.my/api/push/check", {
        headers: { authorization: "Bearer rahsia" },
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ paused: true });
    expect(store.readCheckStatus).not.toHaveBeenCalled();
    expect(store.allRecords).not.toHaveBeenCalled();
  });

  it("langganan baharu ditolak dengan 503 tanpa menulis storan", async () => {
    const res = await subscribe(
      new Request("https://hezy.my/api/push/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      }),
    );
    expect(res.status).toBe(503);
    expect(store.saveRecord).not.toHaveBeenCalled();
  });

  it("notifikasi ujian ditolak dengan 503 tanpa membaca storan", async () => {
    const res = await sendTest(
      new Request("https://hezy.my/api/push/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ endpoint: ENDPOINT }),
      }),
    );
    expect(res.status).toBe(503);
    expect(store.readRecord).not.toHaveBeenCalled();
  });
});
