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
import { decimalTransformer } from "../utils/decimalTransformer.js";
import { dateOnlyTransformer } from "../utils/dateOnlyTransformer.js";

export const ACCOUNT_STATUS = ["ACTIVE", "ACTIVE_WITH_DEBTS", "DEACTIVATED"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUS)[number];

const accountStatusCheck = ACCOUNT_STATUS.map((value) => `'${value}'`).join(", ");

/**
 * Billing account — the per-custcode grouping layer between Client and Creance.
 *
 * One Client may own multiple Accounts (one per custcode), and each Account may
 * own multiple Creances. Today's billing import still produces exactly one
 * Creance per Account (the source is one aggregate row per custcode), but the
 * schema now allows that to grow in later prompts without another migration.
 *
 * All raw billing reference columns that previously lived on Creance and were
 * identical across every créance of the same custcode live here now — they are
 * account-level facts, not per-créance facts.
 */
@Entity("accounts")
@Check("CHK_ACCOUNT_STATUS", `"status" IN (${accountStatusCheck})`)
export class Account {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column({ type: "varchar2", length: 36 })
  clientId!: string;

  @ManyToOne(() => Client, { onDelete: "CASCADE" })
  @JoinColumn({ name: "clientId" })
  client!: Client;

  // The real-world reference number from the billing export — there is no
  // separate invoice number in this data source. Unique per account: one
  // client can have several accounts, each with its own custcode. The import
  // upserts on this column, making re-imports idempotent (rule 17).
  @Column({ type: "varchar2", length: 128, unique: true })
  custcode!: string;

  @Index()
  @Column({ type: "varchar2", length: 24, default: "ACTIVE" })
  status!: AccountStatus;

  // Commercial — internal rep/agent code for this account.
  @Column({ type: "varchar2", length: 64, nullable: true })
  commercialCode!: string | null;

  // Contact phone number. Not populated by today's billing import — added so
  // collectors can capture it later. At new créance initialization only, a
  // non-null, non-empty value selects Track C instead of Track D.
  @Column({ type: "varchar2", length: 32, nullable: true })
  phone!: string | null;

  // Cs_Group — previously used transiently in the import to resolve org name vs
  // contact name, then discarded. Now also persisted for traceability.
  // The import resolution logic itself is unchanged; this is an additive store.
  @Column({ type: "varchar2", length: 64, nullable: true })
  csGroup!: string | null;

  // Cust_Active_Date — per-account activation date, genuinely varies per row.
  // `dateOnlyTransformer` is required so node-oracledb DATE values hydrate as
  // real JS Date objects instead of "YYYY-MM-DD" strings.
  @Column({ type: "date", nullable: true, transformer: dateOnlyTransformer })
  accountActiveDate!: Date | null;

  // Cust_Deact_Date — stored raw as requested, but this value was identical
  // across ALL 848 rows of the reference export (a snapshot/export date, not a
  // true per-account deactivation date). MUST NOT be used in any business logic.
  // The relance-scheduler aging calculation is anchored on Creance.createdAt
  // and must remain so — do not "fix" it to use this field.
  @Column({ type: "date", nullable: true, transformer: dateOnlyTransformer })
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

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
