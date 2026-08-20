import { apiClient, unwrapPaginated, unwrap } from "@/lib/api/client";
import type { ListQuery, Paginated } from "@/types/api";
import type { User, UserRole } from "@/types/user";

export type UserPreferences = Record<string, unknown>;

export const getMyPreferences = async (): Promise<UserPreferences> => {
  const response = await apiClient.get("/users/me/preferences");
  return unwrap<UserPreferences>(response);
};

export const updateMyPreferences = async (preferences: UserPreferences): Promise<UserPreferences> => {
  const response = await apiClient.patch("/users/me/preferences", preferences);
  return unwrap<UserPreferences>(response);
};

export interface ListUsersQuery extends ListQuery {
  sortBy?: "username" | "createdAt";
}

export const listUsers = async (query: ListUsersQuery = {}): Promise<Paginated<User>> => {
  const response = await apiClient.get("/users", { params: query });
  return unwrapPaginated<User>(response);
};

export interface CreateUserInput {
  username: string;
  role?: UserRole;
}

export const createUser = async (input: CreateUserInput): Promise<User> => {
  const response = await apiClient.post("/users", input);
  return unwrap<User>(response);
};

export interface UpdateUserInput {
  role?: UserRole;
  isActive?: boolean;
}

export const updateUser = async (id: string, input: UpdateUserInput): Promise<User> => {
  const response = await apiClient.patch(`/users/${id}`, input);
  return unwrap<User>(response);
};

export const deactivateUser = async (id: string): Promise<User> => {
  const response = await apiClient.delete(`/users/${id}`);
  return unwrap<User>(response);
};
