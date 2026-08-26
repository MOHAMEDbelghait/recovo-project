import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { User } from "./User.js";
import { Creance } from "./Creance.js";

export enum NotificationType {
  RELANCE_STEP_ADVANCED = "RELANCE_STEP_ADVANCED",
  UNASSIGNED_CREANCE_ADVANCED = "UNASSIGNED_CREANCE_ADVANCED",
  DAILY_ACTION_DIGEST = "DAILY_ACTION_DIGEST",
  PAYMENT_LIKELY_DETECTED = "PAYMENT_LIKELY_DETECTED",
}

const typeCheck = Object.values(NotificationType)
  .map((value) => `'${value}'`)
  .join(", ");

/**
 * In-app notification for a single user. Notifications are never broadcast:
 * every row belongs to exactly one user and is only readable by that user.
 *
 * `relatedCreanceId` links single-créance notifications to one record.
 * `relatedCreanceIds` permanently records the exact créance set represented by
 * a digest notification so later exports never infer membership from live dates.
 *
 * Oracle has no native enum type and TypeORM's Oracle driver does not emit the
 * varchar+CHECK fallback, so the constraint is declared explicitly (rule 22).
 */
@Entity("notifications")
@Check("CHK_NOTIFICATION_TYPE", `"type" IN (${typeCheck})`)
export class Notification {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column({ type: "varchar2", length: 36 })
  userId!: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "userId" })
  user!: User;

  @Column({ type: "varchar2", length: 32 })
  type!: NotificationType;

  @Column({ type: "varchar2", length: 255 })
  title!: string;

  @Column({ type: "varchar2", length: 2000 })
  message!: string;

  @Index()
  @Column({ type: "varchar2", length: 36, nullable: true })
  relatedCreanceId!: string | null;

  @ManyToOne(() => Creance, { onDelete: "CASCADE", nullable: true })
  @JoinColumn({ name: "relatedCreanceId" })
  relatedCreance!: Creance | null;

  @Column({
    type: "clob",
    nullable: true,
    transformer: {
      to: (value: string[] | null) => (value === null ? null : JSON.stringify(value)),
      from: (value: string | null) => {
        if (value === null) return null;
        try {
          const parsed: unknown = JSON.parse(value);
          return Array.isArray(parsed) && parsed.every((id) => typeof id === "string")
            ? parsed
            : null;
        } catch {
          return null;
        }
      },
    },
  })
  relatedCreanceIds!: string[] | null;

  // Oracle has no native BOOLEAN type; stored as NUMBER (1 = true, 0 = false).
  // The transformer normalizes every read to a real JS boolean regardless of
  // which query path produced the row (find, save-return, etc.).
  @Column({
    type: "number",
    default: 0,
    transformer: {
      to: (value: boolean) => (value ? 1 : 0),
      from: (value: number) => Boolean(value),
    },
  })
  isRead!: boolean;

  @Column({ type: "timestamp", nullable: true })
  readAt!: Date | null;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;
}
