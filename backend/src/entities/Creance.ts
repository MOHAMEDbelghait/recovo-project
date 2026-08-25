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
import { Account } from "./Account.js";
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
  "WRITTEN_OFF",
] as const;

export type CreanceStatus = (typeof CREANCE_STATUS)[number];

export const WRITE_OFF_REASONS = [
  "NO_CONTACT_OR_FILES",
  "DECEASED",
  "SIM_TEST",
  "CONFIRMED_FRAUD",
  "MISSING_DOCUMENTATION",
  "FULLY_ESCALATED_NO_PAYMENT",
] as const;

export type WriteOffReason = (typeof WRITE_OFF_REASONS)[number];

const statusCheck = CREANCE_STATUS.map((value) => `'${value}'`).join(", ");
const writeOffReasonCheck = WRITE_OFF_REASONS.map((value) => `'${value}'`).join(", ");

/**
 * Oracle has no native enum type and TypeORM's Oracle driver does not emit the
 * varchar+CHECK fallback, so the constraint is declared explicitly (rule 22).
 * Re-verify this constraint whenever CREANCE_STATUS or WRITE_OFF_REASONS changes.
 */
@Entity("creances")
@Check("CHK_CREANCE_STATUS", `"status" IN (${statusCheck})`)
@Check("CHK_CREANCE_WRITE_OFF_REASON", `"writeOffReason" IS NULL OR "writeOffReason" IN (${writeOffReasonCheck})`)
export class Creance {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column({ type: "varchar2", length: 36 })
  accountId!: string;

  @ManyToOne(() => Account, { onDelete: "CASCADE" })
  @JoinColumn({ name: "accountId" })
  account!: Account;

  // Drives the per-user access boundary: services must filter every read/write
  // on this entity by assignedUserId = req.user!.userId (rule 7).
  @Index()
  @Column({ type: "varchar2", length: 36, nullable: true })
  assignedUserId!: string | null;

  @ManyToOne(() => User, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "assignedUserId" })
  assignedUser!: User | null;

  // Tot_Facture_In
  @Column({
    type: "decimal",
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount!: Decimal;

  // Snapshot of `amount` taken ONCE, at créance creation (first import of
  // this custcode) — the "as originally invoiced" total. Billing re-imports
  // keep refreshing `amount` (the current outstanding balance) but must
  // NEVER touch this column afterward, so `originalAmount - amount` always
  // reflects genuine payment/recovery progress since day one. Rows that
  // existed before this column was introduced were backfilled with their
  // `amount` at migration time (see the corresponding migration) — a
  // best-effort approximation for pre-existing data, not a claim that no
  // payment had already occurred on those rows before the backfill.
  @Column({
    type: "decimal",
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  originalAmount!: Decimal;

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

  // Reason recorded when status transitions to WRITTEN_OFF. Kept as a
  // historical record even if status is later changed away from WRITTEN_OFF.
  @Column({ type: "varchar2", length: 32, nullable: true })
  writeOffReason!: WriteOffReason | null;

  // Timestamp set server-side when status transitions to WRITTEN_OFF. Kept
  // as a historical record even if status is later changed away.
  @Column({ type: "timestamp", nullable: true })
  writeOffAt!: Date | null;

  // Updated every time a billing import touches this row.
  @Column({ type: "timestamp" })
  lastSyncedAt!: Date;

  // Position within whichever relance track currently applies (see
  // constants/relance.ts — track is selected fresh every time it's evaluated,
  // from amount + Account.phone, never cached). Anchored on createdAt —
  // "days since we started tracking this case," NOT true days since the
  // invoice became overdue (Cust_Deact_Date is a constant snapshot date
  // across every source row and was deliberately never imported). Known
  // approximation; do not treat it as more precise than that anywhere.
  // Default 0 = no step reached yet. NOT comparable across a track change
  // (e.g. a re-import moving the créance from Track B to Track A) — a
  // deliberate simplification, not a bug; a créance that crosses tracks does
  // not preserve any notion of "equivalent progress" in the new track.
  @Column({ type: "int", default: 0 })
  relanceStepIndex!: number;

  // Set only when relanceStepIndex actually advances — never touched on a
  // scheduler run that produces no change, so a "no-op" daily run leaves this
  // column alone (unlike @UpdateDateColumn, which would bump on any save).
  @Column({ type: "timestamp", nullable: true })
  relanceStepUpdatedAt!: Date | null;

  // references BL — opaque raw text from the source's "references BL" field.
  // No sample data was available at scope time; actual format/meaning is
  // unconfirmed. Stored as-is; revisit if real imports reveal a structured
  // format that warrants parsing or typing differently.
  //
  // IMPORTANT: this column is NOT a business key. It is not unique, not
  // indexed for lookup, and must NEVER be used for import matching, identity,
  // or any uniqueness check — display/traceability only. A field named
  // "reference" is easy to mistake for a natural key; do not. The real
  // identifier of a Creance is its DB-generated UUID `id`, and the natural
  // key the import upserts on lives on Account.custcode, not here.
  @Column({ type: "varchar2", length: 500, nullable: true })
  reference!: string | null;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
