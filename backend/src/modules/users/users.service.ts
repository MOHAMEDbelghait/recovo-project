import { Not, type FindOptionsOrder } from "typeorm";
import { AppDataSource } from "../../config/data-source.js";
import { User, UserRole } from "../../entities/User.js";
import { AppError } from "../../utils/AppError.js";
import type { CreateUserDto, ListUsersQuery, UpdateUserDto, UserSortField } from "./users.types.js";

const userRepo = () => AppDataSource.getRepository(User);

export const list = async (query: ListUsersQuery) => {
  const { page, limit, sortBy, order } = query;

  const sortField: UserSortField = sortBy ?? "createdAt";
  const sortOrder = order ?? "desc";
  const orderClause: FindOptionsOrder<User> = {
    [sortField]: sortOrder.toUpperCase() as "ASC" | "DESC",
    // Stable tiebreaker so paginated results don't shift across pages.
    id: "ASC",
  };

  const [items, total] = await userRepo().findAndCount({
    order: orderClause,
    skip: (page - 1) * limit,
    take: limit,
  });

  return { items, page, limit, total };
};

export const create = async (dto: CreateUserDto) => {
  const existing = await userRepo().findOne({ where: { username: dto.username } });
  if (existing) {
    throw new AppError("A user with this username already exists", 409);
  }

  const user = userRepo().create({ username: dto.username, role: dto.role, isActive: true });
  return userRepo().save(user);
};

export const update = async (id: string, dto: UpdateUserDto, actorId: string) => {
  if (Object.keys(dto).length === 0) {
    throw new AppError("No changes provided", 400); // rule 27 — empty update guard
  }

  const user = await userRepo().findOne({ where: { id } });
  if (!user) {
    throw new AppError("User not found", 404);
  }

  const wouldStripAdmin = dto.role !== undefined && dto.role !== UserRole.ADMIN;
  const wouldDeactivate = dto.isActive === false;
  const isSensitiveChange = wouldStripAdmin || wouldDeactivate;

  // Best practice: no self-service role/deactivation changes, regardless of
  // how many other admins exist — always requires a different admin to act.
  if (id === actorId && isSensitiveChange) {
    throw new AppError(
      "You cannot change your own role or deactivate your own account — ask another admin to do this",
      403,
    );
  }

  // Separate guard: never allow the LAST remaining active admin to be
  // stripped/deactivated by anyone, self or otherwise.
  const isCurrentlyActiveAdmin = user.role === UserRole.ADMIN && user.isActive;
  if (isCurrentlyActiveAdmin && isSensitiveChange) {
    const otherActiveAdmins = await userRepo().count({
      where: { role: UserRole.ADMIN, isActive: true, id: Not(user.id) },
    });
    if (otherActiveAdmins === 0) {
      throw new AppError("Cannot remove or deactivate the last remaining admin", 400);
    }
  }

  Object.assign(user, dto);
  return userRepo().save(user);
};

export const deactivate = async (id: string, actorId: string) => {
  return update(id, { isActive: false }, actorId);
};