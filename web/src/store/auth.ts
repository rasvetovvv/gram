import { create } from "zustand";

import { clearChatOutbox } from "@/lib/chat-outbox";
import type { User } from "@/lib/types";

export type AuthStatus = "idle" | "checking" | "authenticated" | "guest";

type AuthState = {
  user: User | null;
  status: AuthStatus;
  setUser: (user: User) => void;
  setStatus: (status: AuthStatus) => void;
  clearSession: (keepOutbox?: boolean) => void;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  status: "idle",
  setUser: (user) => set({ user, status: "authenticated" }),
  setStatus: (status) => set({ status }),
  clearSession: (keepOutbox = false) => {
    const user = get().user;
    if (user && !keepOutbox) clearChatOutbox(user.id);
    set({ user: null, status: "guest" });
  }
}));
