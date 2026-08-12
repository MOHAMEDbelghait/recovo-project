import { apiClient, unwrap } from "@/lib/api/client";
import type { SessionUser } from "@/types/user";

export const login = async (username: string, password: string): Promise<SessionUser> => {
  const response = await apiClient.post("/auth/login", { username, password });
  return unwrap<{ user: SessionUser }>(response).user;
};

export const logout = async (): Promise<void> => {
  await apiClient.post("/auth/logout");
};
