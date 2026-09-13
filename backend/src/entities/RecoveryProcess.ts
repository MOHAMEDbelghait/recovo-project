import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { RecoveryProcessStatus } from "../constants/recoveryProcess.js";
import { User } from "./User.js";
import { RecoveryProcessVersion } from "./RecoveryProcessVersion.js";

const statusCheck = Object.values(RecoveryProcessStatus)
  .map((value) => `'${value}'`)
  .join(", ");

/**
 * A reusable, named recovery-process definition. Processes cannot be deleted;
 * they may be deactivated via `status`. Every process has one or more ordered
 * versions.
 */
@Entity("recovery_processes")
@Check("CHK_RECOVERY_PROCESS_STATUS", `"status" IN (${statusCheck})`)
@Check("CHK_RECOVERY_PROCESS_PRIORITY", `"priority" >= 0`)
export class RecoveryProcess {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar2", length: 255 })
  name!: string;

  @Column({ type: "varchar2", length: 2000, nullable: true })
  description!: string | null;

  @Column({ type: "varchar2", length: 16, default: RecoveryProcessStatus.ACTIVE })
  status!: RecoveryProcessStatus;

  /**
   * Selection priority. Higher values are chosen first. Ties at the highest
   * matching priority are treated as ambiguous and reject selection.
   */
  @Column({ type: "int", default: 0 })
  priority!: number;

  @Column({ type: "varchar2", length: 36, nullable: true })
  createdByUserId!: string | null;

  @ManyToOne(() => User, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "createdByUserId" })
  createdByUser!: User | null;

  @OneToMany(() => RecoveryProcessVersion, (version) => version.recoveryProcess)
  versions!: RecoveryProcessVersion[];

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
