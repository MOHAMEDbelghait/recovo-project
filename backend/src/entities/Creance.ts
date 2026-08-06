import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { Decimal } from "decimal.js";
import { Client } from "./Client.js";
import { User } from "./User.js";
import { decimalTransformer } from "../utils/decimalTransformer.js";
import { dateOnlyTransformer } from "../utils/dateOnlyTransformer.js";

export const CREANCE_STATUS = [
  "PENDING",
  "IN_PROGRESS",
  "PROMISED",
  "PAID",
  "DISPUTED",
  "LEGAL",
  "UNRECOVERED",
] as const;

export type CreanceStatus = (typeof CREANCE_STATUS)[number];

const statusCheck = CREANCE_STATUS.map((value) => `'${value}'`).join(", ");

/**
 * Oracle has no native enum type and TypeORM's Oracle driver does not emit the
 * varchar+CHECK fallback, so the constraint is declared explicitly (rule 22).
 * Re-verify this constraint whenever CREANCE_STATUS changes.
 */
@Entity("creances")
@Check("CHK_CREANCE_STATUS", `"status" IN (${statusCheck})`)
export class Creance {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column({ type: "varchar2", length: 36 })
  clientId!: string;

  @ManyToOne(() => Client, { onDelete: "CASCADE" })
  @JoinColumn({ name: "clientId" })
  client!: Client;

  // Drives the per-user access boundary: services must filter every read/write
  // on this entity by assignedUserId = req.user!.userId (rule 7).
  @Index()
  @Column({ type: "varchar2", length: 36, nullable: true })
  assignedUserId!: string | null;

  @ManyToOne(() => User, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "assignedUserId" })
  assignedUser!: User | null;

  // Natural key from the external billing system; also the idempotency guard
  // against duplicate imports of the same invoice (rule 17).
  @Column({ type: "varchar2", length: 128, unique: true })
  invoiceReference!: string;

  @Column({
    type: "decimal",
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount!: Decimal;

  @Index()
  @Column({ type: "varchar2", length: 16 })
  status!: CreanceStatus;

  @Column({ type: "date", transformer: dateOnlyTransformer })
  dueDate!: Date;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
