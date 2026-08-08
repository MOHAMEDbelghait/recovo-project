import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

export enum UserRole {
  ADMIN = "ADMIN",
  SUPER_USER = "SUPER_USER",
  USER = "USER",
}

const roleCheck = Object.values(UserRole)
  .map((value) => `'${value}'`)
  .join(", ");

@Entity("users")
@Check("CHK_USER_ROLE", `"role" IN (${roleCheck})`)
export class User {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  // Must match the user's AD/Windows username exactly — this table IS the whitelist.
  @Column({ type: "varchar2", length: 255, unique: true })
  username!: string;

  @Column({ type: "varchar2", length: 32, default: UserRole.USER })
  role!: UserRole;

  // Oracle has no native BOOLEAN type; store as number (1 = true, 0 = false)
  @Column({ type: "number", default: 1 })
  isActive!: boolean;

  // No passwordHash column — credentials are never stored here.
  // Every login re-verifies against AD via LDAP bind (see auth.service.ts).

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}