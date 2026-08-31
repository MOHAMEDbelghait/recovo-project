import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Decimal } from "decimal.js";
import { Account } from "./Account.js";
import { Creance } from "./Creance.js";
import { PaymentImport } from "./PaymentImport.js";
import { decimalTransformer } from "../utils/decimalTransformer.js";
import { dateOnlyTransformer } from "../utils/dateOnlyTransformer.js";

/**
 * One confirmed payment transaction from the IT payment file
 * (FI119_TRAITE_POS_[YYYYMMDD].csv).
 *
 * The payment source identifies the target account via `grand_compte`
 * (= Account.custcode). The relationship is therefore Account-level.
 * The active Créance at import time is also captured as `creanceId` so
 * query-time reconciliation can attribute the payment to the correct
 * recovery case without mutating the Créance.
 *
 * Multiple Payment rows can exist for the same Account — each CSV row
 * represents a separate confirmed payment transaction.
 */
@Entity("payments")
export class Payment {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column({ type: "varchar2", length: 36 })
  accountId!: string;

  @ManyToOne(() => Account, { onDelete: "CASCADE" })
  @JoinColumn({ name: "accountId" })
  account!: Account;

  // Montant — confirmed payment amount. Uses the project's standard
  // decimal(12,2) + decimalTransformer for safe money handling (rule 19).
  @Column({
    type: "decimal",
    precision: 12,
    scale: 2,
    transformer: decimalTransformer,
  })
  amount!: Decimal;

  // Date_paie — the calendar date the payment was made, from the CSV.
  // Stored as DATE (not TIMESTAMP) via dateOnlyTransformer so the value
  // stays timezone-stable (same convention as Interaction.promisedDate).
  @Index()
  @Column({ type: "date", transformer: dateOnlyTransformer })
  paymentDate!: Date;

  // Num_serie — serial/receipt number from the point-of-sale system.
  @Column({ type: "varchar2", length: 64, nullable: true })
  numSerie!: string | null;

  // Cod_caisse — cashier/register code.
  @Column({ type: "varchar2", length: 64, nullable: true })
  codCaisse!: string | null;

  // Num_doc — document number.
  @Column({ type: "varchar2", length: 64, nullable: true })
  numDoc!: string | null;

  // Mode de paiement — payment method label from the source (stored raw).
  @Column({ type: "varchar2", length: 64, nullable: true })
  paymentMethod!: string | null;

  // Back-reference to the import run that created this row. Nullable only
  // defensively (every real row will have one) — allows orphan cleanup if
  // a partial import is later rolled back.
  @Index()
  @Column({ type: "varchar2", length: 36, nullable: true })
  paymentImportId!: string | null;

  @ManyToOne(() => PaymentImport, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "paymentImportId" })
  paymentImport!: PaymentImport | null;

  // Active créance resolved at import time. Nullable for pre-existing
  // payments or accounts with no active recovery case at the moment of
  // import. Enables query-time paid/remaining calculations per créance.
  @Index()
  @Column({ type: "varchar2", length: 36, nullable: true })
  creanceId!: string | null;

  @ManyToOne(() => Creance, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "creanceId" })
  creance!: Creance | null;

  // Timestamp when this row was inserted by the import pipeline.
  @Column({ type: "timestamp" })
  importedAt!: Date;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;
}
