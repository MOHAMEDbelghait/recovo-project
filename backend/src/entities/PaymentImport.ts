import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { dateOnlyTransformer } from "../utils/dateOnlyTransformer.js";

export const PAYMENT_IMPORT_STATUS = ["SUCCESS", "PARTIAL", "FAILED"] as const;

export type PaymentImportStatus = (typeof PAYMENT_IMPORT_STATUS)[number];

const statusCheck = PAYMENT_IMPORT_STATUS.map((value) => `'${value}'`).join(", ");

/**
 * One imported payment file run. Mirrors BillingSyncLog's role for the billing
 * import pipeline — a permanent record of every IT payment file processed.
 *
 * File identity uses the full filename (`FI119_TRAITE_POS_[YYYYMMDD].csv`)
 * with a UNIQUE constraint so re-uploading the same file is caught at the
 * database level. `filename` is preferred over `fileDate` because:
 *   - it is the complete, unambiguous natural key the admin sees and uploads;
 *   - the IT naming convention guarantees one file per date, so filename
 *     uniqueness implies date uniqueness;
 *   - duplicate detection works even if the date-parsing logic changes or if
 *     a file with an unusual name is manually corrected and re-uploaded.
 *
 * Oracle has no native enum type — the CHECK constraint is declared explicitly
 * (rule 22).
 */
@Entity("payment_imports")
@Check("CHK_PAYMENT_IMPORT_STATUS", `"status" IN (${statusCheck})`)
export class PaymentImport {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  // The original filename as uploaded. UNIQUE constraint prevents duplicate
  // imports of the same file (rule 17 — idempotency for financial resources).
  @Column({ type: "varchar2", length: 255, unique: true })
  filename!: string;

  // The business date extracted from the filename (YYYYMMDD portion).
  // Stored separately for query convenience (e.g. "show imports by month")
  // without parsing the filename at query time.
  @Index()
  @Column({ type: "date", transformer: dateOnlyTransformer })
  fileDate!: Date;

  @Column({ type: "number", default: 0 })
  recordsProcessed!: number;

  @Column({ type: "number", default: 0 })
  recordsImported!: number;

  @Column({ type: "number", default: 0 })
  recordsUnmatched!: number;

  @Column({ type: "number", default: 0 })
  recordsFailed!: number;

  // Count of valid Payment rows that were inserted against an Account which
  // had NO active Creance at import time. The payments are still legitimate
  // confirmed transactions and are persisted regardless — this counter only
  // makes the "no open recovery case" situation visible to the admin so it
  // can be investigated. It is informational, NOT a failure indicator: rows
  // counted here are already counted in `recordsImported`.
  @Column({ type: "number", default: 0 })
  recordsWithoutActiveCreance!: number;

  @Column({ type: "varchar2", length: 16 })
  status!: PaymentImportStatus;

  @Column({ type: "varchar2", length: 2000, nullable: true })
  errorMessage!: string | null;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
