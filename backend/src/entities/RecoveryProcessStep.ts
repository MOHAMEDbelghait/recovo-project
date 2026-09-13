import {
  Column,
  Check,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from "typeorm";
import { RecoveryProcessVersion } from "./RecoveryProcessVersion.js";
import type { RecoveryProcessVersion as RecoveryProcessVersionType } from "./RecoveryProcessVersion.js";
import { RecoveryActionType, RecoveryDurationUnit } from "../constants/recoveryProcess.js";

/**
 * One ordered step inside a RecoveryProcessVersion. This entity contains only
 * the structural fields needed for the first architectural step: ordering,
 * duration, and an action-type placeholder. Actual action execution logic will
 * be added in a follow-up task.
 */
@Entity("recovery_process_steps")
@Check("CHK_RECOVERY_PROCESS_STEP_DURATION", `"durationValue" > 0`)
@Unique("UQ_RECOVERY_PROCESS_STEP_INDEX", ["recoveryProcessVersionId", "stepIndex"])
export class RecoveryProcessStep {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column({ type: "varchar2", length: 36 })
  recoveryProcessVersionId!: string;

  @ManyToOne(() => RecoveryProcessVersion)
  @JoinColumn({ name: "recoveryProcessVersionId" })
  recoveryProcessVersion!: RecoveryProcessVersionType;

  @Column({ type: "int" })
  stepIndex!: number;

  @Column({ type: "number" })
  durationValue!: number;

  @Column({ type: "varchar2", length: 16 })
  durationUnit!: RecoveryDurationUnit;

  /**
   * Placeholder for the action that this step executes. Concrete action types
   * and their configurations are intentionally left for the next step.
   */
  @Column({ type: "varchar2", length: 32, default: RecoveryActionType.PLACEHOLDER })
  actionType!: RecoveryActionType;

  /**
   * Opaque action configuration object stored as JSON. Reserved for the next
   * step; kept as a clean extension point.
   */
  @Column({ type: "clob", nullable: true })
  actionConfig!: string | null;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;
}
