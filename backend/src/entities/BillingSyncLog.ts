import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

export const BILLING_SYNC_STATUS = ["SUCCESS", "FAILED", "PARTIAL"] as const;

export type BillingSyncStatus = (typeof BILLING_SYNC_STATUS)[number];

const statusCheck = BILLING_SYNC_STATUS.map((value) => `'${value}'`).join(", ");

@Entity("billing_sync_logs")
@Check("CHK_BILLING_SYNC_STATUS", `"status" IN (${statusCheck})`)
export class BillingSyncLog {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  // Single snapshot timestamp for the whole import run. Deliberately NOT
  // stored per-créance: the source file's Cust_Deact_Date is identical across
  // every row (it's an export snapshot date, not per-account data), so storing
  // it per-row would be misleading.
  @Index()
  @Column({ type: "timestamp" })
  runAt!: Date;

  @Column({ type: "varchar2", length: 16 })
  status!: BillingSyncStatus;

  @Column({ type: "number", default: 0 })
  recordsProcessed!: number;

  @Column({ type: "number", default: 0 })
  recordsSkipped!: number;

  @Column({ type: "varchar2", length: 2000, nullable: true })
  errorMessage!: string | null;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
