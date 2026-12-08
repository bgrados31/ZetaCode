import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import { isTauriRuntime } from "../../lib/tauri";

interface DeviceState {
  /** OS account name shown in the sidebar footer. */
  userName: string;
  /** Machine name shown wherever the UI refers to "this device". */
  hostName: string;
  load: () => Promise<void>;
}

/** Real identity of the local machine; never hardcode a user or PC name in UI. */
export const useDeviceStore = create<DeviceState>((set) => ({
  userName: "You",
  hostName: "This PC",
  load: async () => {
    if (!isTauriRuntime()) return;
    try {
      const info = await invoke<{ userName: string; hostName: string }>("get_device_info");
      set({ userName: info.userName, hostName: info.hostName });
    } catch {
      // keep neutral defaults
    }
  },
}));
