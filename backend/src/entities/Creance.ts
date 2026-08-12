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

  // Relance (reminder) stage driven by the relance-scheduler job. Anchored on
  // createdAt — "days since we started tracking this case," NOT true days since
  // the invoice became overdue (Cust_Deact_Date is a constant snapshot date
  // across every source row and was deliberately never imported). Known
  // approximation; do not treat it as more precise than that anywhere.
  // Default 0 = no reminder due yet. Advanced only on a real forward move by
  // the scheduler; untouched on runs that produce no change (rule 17).
  @Column({ type: "int", default: 0 })
  relanceStage!: number;

  // Set only when relanceStage actually advances — never touched on a scheduler
  // run that produces no change, so a "no-op" daily run leaves this column
  // alone (unlike @UpdateDateColumn, which would bump on any save).
  @Column({ type: "timestamp", nullable: true })
  relanceStageUpdatedAt!: Date | null;

  // Commercial — internal rep/agent code for this account.
  @Column({ type: "varchar2", length: 64, nullable: true })
  commercialCode!: string | null;

  // Cs_Group — previously used transiently in the import to resolve org name vs
  // contact name, then discarded. Now also persisted for traceability.
  // The import resolution logic itself is unchanged; this is an additive store.
  @Column({ type: "varchar2", length: 64, nullable: true })
  csGroup!: string | null;

  // Cust_Active_Date — per-account activation date, genuinely varies per row.
  @Column({ type: "date", nullable: true })
  accountActiveDate!: Date | null;

  // Cust_Deact_Date — stored raw as requested, but this value was identical
  // across ALL 848 rows of the reference export (a snapshot/export date, not a
  // true per-account deactivation date). MUST NOT be used in any business logic.
  // The relance-scheduler aging calculation is anchored on Creance.createdAt
  // and must remain so — do not "fix" it to use this field.
  @Column({ type: "date", nullable: true })
  accountSnapshotDeactDate!: Date | null;

  // Tot_Facture — raw reference total from the billing export. Display/traceability
  // only. Creance.amount continues to be driven by Tot_Facture_In exclusively.
  @Column({ type: "decimal", precision: 12, scale: 2, transformer: decimalTransformer, nullable: true })
  totalFactureRaw!: Decimal | null;

  // Tot_Facture_Dp — raw billing reference value.
  @Column({ type: "decimal", precision: 12, scale: 2, transformer: decimalTransformer, nullable: true })
  totalFactureDp!: Decimal | null;

  // Tot_Facture_Co — raw billing reference value. Known to be 0 in every row of
  // the reference export, but stored as-is per each import row regardless.
  @Column({ type: "decimal", precision: 12, scale: 2, transformer: decimalTransformer, nullable: true })
  totalFactureCo!: Decimal | null;

  // Nbre_Facture_Payer — number of paid invoices, raw billing reference.
  @Column({ type: "number", nullable: true })
  paidInvoiceCount!: number | null;

  // total_gc — DISPLAY/REFERENCE ONLY. This value is fully derived:
  // total_gc = Tot_Facture_In + montant_eng (exact match on all reference rows).
  // It is NOT independent data. computedTotal and all business math derive
  // values independently and must NEVER read from this column.
  @Column({ type: "decimal", precision: 12, scale: 2, transformer: decimalTransformer, nullable: true })
  totalGcRaw!: Decimal | null;

  // references BL — opaque raw text. No sample data was available at scope time;
  // actual format/meaning is unconfirmed. Stored as-is; revisit if real imports
  // reveal a structured format that warrants parsing or typing differently.
  @Column({ type: "varchar2", length: 500, nullable: true })
  referenceBL!: string | null;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
