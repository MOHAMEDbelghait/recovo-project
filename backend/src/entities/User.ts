import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

/**
 * No role column by design — every whitelisted user has the same access level
 * (rule 7). Access is scoped per-resource via assignment, not by role.
 */
@Entity("users")
export class User {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar2", length: 64, unique: true })
  username!: string;

  @Column({ type: "varchar2", length: 255, select: false })
  passwordHash!: string;

  @Column({ type: Boolean, default: true })
  isActive!: boolean;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
