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

  // The real-world reference number from the billing export — there is no
  // separate invoice number in this data source. Also the natural key the
  // import upserts on, making re-imports idempotent (rule 17).
  @Column({ type: "varchar2", length: 128, unique: true })
  custcode!: string;

  // Tot_Facture_In
  @Column({
    type: "decimal",
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount!: Decimal;

  // Nbre_Facture_Impayer
  @Column({ type: "number" })
  unpaidInvoiceCount!: number;

  // montant_eng — kept separate, never summed into "amount owed" anywhere.
  @Column({
    type: "decimal",
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  engagedAmount!: Decimal;

  // Card_Num — reference only, never used for matching/dedup.
  @Column({ type: "varchar2", length: 64, nullable: true })
  cardNum!: string | null;

  // REASON_BLACKLIST — the import normalizes the literal "NULL" and empty
  // string to a real null before it ever lands here.
  @Column({ type: "varchar2", length: 500, nullable: true })
  blacklistReason!: string | null;

  // Collector-owned state: the import sets PENDING on first creation and must
  // NEVER overwrite it on an existing row.
  @Index()
  @Column({ type: "varchar2", length: 16 })
  status!: CreanceStatus;

  // Updated every time a billing import touches this row.
  @Column({ type: "timestamp" })
  lastSyncedAt!: Date;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
