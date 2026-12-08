import { create } from "zustand";

interface LoginModalRequest {
  kind: "github" | "provider";
  title: string;
  providerId?: string;
  profileDir?: string;
  onSuccess?: () => void;
}

interface LoginModalState {
  request: LoginModalRequest | null;
  openGitHubLogin: (onSuccess?: () => void) => void;
  openProviderLogin: (
    providerId: string,
    title: string,
    profileDir?: string,
    onSuccess?: () => void,
  ) => void;
  close: () => void;
}

export const useLoginModalStore = create<LoginModalState>((set) => ({
  request: null,
  openGitHubLogin: (onSuccess) =>
    set({
      request: {
        kind: "github",
        title: "GitHub",
        onSuccess,
      },
    }),
  openProviderLogin: (providerId, title, profileDir, onSuccess) =>
    set({
      request: {
        kind: "provider",
        title,
        providerId,
        profileDir,
        onSuccess,
      },
    }),
  close: () => set({ request: null }),
}));
