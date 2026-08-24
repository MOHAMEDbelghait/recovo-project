import { apiClient, unwrapPaginated, unwrap } from "@/lib/api/client";
import type { ListQuery, Paginated } from "@/types/api";
import type { User, UserRole } from "@/types/user";

export interface ListUsersQuery extends ListQuery {
  sortBy?: "username" | "createdAt";
}

export const listUsers = async (query: ListUsersQuery = {}): Promise<Paginated<User>> => {
  const response = await apiClient.get("/users", { params: query });
  return unwrapPaginated<User>(response);
};

export const listAllUsers = async (): Promise<User[]> => {
  const users: User[] = [];
  let page = 1;
  let hasNext = true;
  while (hasNext) {
    const result = await listUsers({ page, limit: 100, sortBy: "username", order: "asc" });
    users.push(...result.items);
    hasNext = result.pagination.hasNext;
    page += 1;
  }
  return users;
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
