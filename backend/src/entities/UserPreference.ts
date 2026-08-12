import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from "typeorm";
import { User } from "./User.js";

/**
 * Stores per-user UI preferences as an opaque JSON blob.
 *
 * The backend treats this as a pass-through — it neither validates nor
 * interprets the contents. The frontend owns the schema. Primary key is the
 * userId itself (one row per user, no surrogate key needed).
 *
 * Created lazily on the first PATCH /users/me/preferences — users with no
 * preferences stored yet return an empty object {}.
 */
@Entity("user_preferences")
export class UserPreference {
  @PrimaryColumn({ type: "varchar2", length: 36 })
  userId!: string;

  @OneToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "userId" })
  user!: User;

  // Opaque JSON blob — the frontend owns the shape; the backend only stores
  // and returns it. Any valid JSON object is accepted.
  @Column({
    type: "clob",
    nullable: true,
    transformer: {
      to: (value: Record<string, unknown> | null) =>
        value ? JSON.stringify(value) : null,
      from: (value: string | null) => {
        if (!value) return null;
        try {
          return JSON.parse(value) as Record<string, unknown>;
        } catch {
          return null;
        }
      },
    },
  })
  prefs!: Record<string, unknown> | null;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
