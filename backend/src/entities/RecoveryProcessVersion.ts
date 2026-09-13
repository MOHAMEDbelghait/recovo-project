import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  Unique,
} from "typeorm";
import { RecoveryProcess } from "./RecoveryProcess.js";
import { RecoveryProcessStep } from "./RecoveryProcessStep.js";
import { User } from "./User.js";

/**
 * One version of a RecoveryProcess. A version is mutable until it is assigned
 * to at least one Creance; after that it is locked forever. The lock is
 * enforced in the service layer and reflected by `isImmutable`.
 *
 * The condition tree is stored as structured JSON (validated on write by Zod)
 * so it can be safely evaluated later without arbitrary code execution.
 */
@Entity("recovery_process_versions")
@Check("CHK_RECOVERY_PROCESS_VERSION_NUMBER", `"versionNumber" > 0`)
@Unique("UQ_RECOVERY_PROCESS_VERSION_NUMBER", ["recoveryProcessId", "versionNumber"])
export class RecoveryProcessVersion {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column({ type: "varchar2", length: 36 })
  recoveryProcessId!: string;

  @ManyToOne(() => RecoveryProcess)
  @JoinColumn({ name: "recoveryProcessId" })
  recoveryProcess!: RecoveryProcess;

  @Column({ type: "int" })
  versionNumber!: number;

  /**
   * Structured condition tree: a logical group whose children are either
   * leaf conditions or nested groups. Stored as JSON so arbitrary nesting is
   * represented safely without self-referencing tables or executable code.
   */
  @Column({ type: "clob" })
  conditions!: string;

  /**
   * Cached denormalization of whether this version is referenced by any
   * Creance. Populated by the migration and maintained by the service layer.
   * Acts as a fast guard against edits; the authoritative check is always the
   * existence of a referencing Creance row.
   */
  @Column({ type: "number", default: 0 })
  isImmutable!: boolean;

  @Column({ type: "varchar2", length: 36, nullable: true })
  createdByUserId!: string | null;

  @ManyToOne(() => User, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "createdByUserId" })
  createdByUser!: User | null;

  @OneToMany(() => RecoveryProcessStep, (step) => step.recoveryProcessVersion)
  steps!: RecoveryProcessStep[];

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;
}
