import { beforeEach, describe, expect, it, vi } from "vitest";

const appUpdate = vi.hoisted(() => ({
  getAppUpdateInfo: vi.fn(),
  startFlexibleUpdate: vi.fn(),
  completeFlexibleUpdate: vi.fn(),
}));
const track = vi.hoisted(() => vi.fn());

vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: () => "android", isPluginAvailable: () => true },
}));
vi.mock("@capawesome/capacitor-app-update", () => ({
  AppUpdate: appUpdate,
  AppUpdateAvailability: { UPDATE_AVAILABLE: 2, UPDATE_NOT_AVAILABLE: 1 },
  FlexibleUpdateInstallStatus: { DOWNLOADED: 11 },
}));
vi.mock("../services/telemetry", () => ({ track }));

import { checkStoreUpdate } from "../services/storeUpdate";

const day = new Date("2026-12-10T12:00:00Z");

describe("atualização pela Play Store", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    appUpdate.startFlexibleUpdate.mockResolvedValue({ code: 0 });
  });

  it("com versão nova, pede a atualização flexível uma vez por dia", async () => {
    appUpdate.getAppUpdateInfo.mockResolvedValue({
      updateAvailability: 2,
      flexibleUpdateAllowed: true,
      availableVersionCode: "76",
    });
    await checkStoreUpdate(day);
    await checkStoreUpdate(day);
    expect(appUpdate.startFlexibleUpdate).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("store_update_shown", { to: "76" });
    expect(track).toHaveBeenCalledWith("store_update_result", { code: 0 });
    await checkStoreUpdate(new Date("2026-12-11T12:00:00Z"));
    expect(appUpdate.startFlexibleUpdate).toHaveBeenCalledTimes(2);
  });

  it("já baixada, instala na abertura", async () => {
    appUpdate.getAppUpdateInfo.mockResolvedValue({
      updateAvailability: 3,
      installStatus: 11,
    });
    await checkStoreUpdate(day);
    expect(appUpdate.completeFlexibleUpdate).toHaveBeenCalled();
    expect(appUpdate.startFlexibleUpdate).not.toHaveBeenCalled();
  });

  it("sem versão nova ou fora da Play, não faz nada", async () => {
    appUpdate.getAppUpdateInfo.mockResolvedValue({ updateAvailability: 1 });
    await checkStoreUpdate(day);
    appUpdate.getAppUpdateInfo.mockRejectedValue(new Error("not owned"));
    await expect(checkStoreUpdate(day)).resolves.toBeUndefined();
    expect(appUpdate.startFlexibleUpdate).not.toHaveBeenCalled();
  });
});
