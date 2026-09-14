import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from "typeorm";
import { RecoveryActionType } from "../constants/recoveryProcess.js";

const booleanTransformer = {
  to: (value: boolean) => (value ? 1 : 0),
  from: (value: number) => Boolean(value),
};

@Entity("recovery_step_executions")
@Index("IDX_RECOVERY_EXEC_CREANCE_ATTEMPT", ["creanceId", "attemptedAt"])
@Index("IDX_RECOVERY_EXEC_VERSION_STEP", ["recoveryProcessVersionId", "stepIndex"])
export class RecoveryStepExecution {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar2", length: 36 })
  creanceId!: string;

  @Column({ type: "varchar2", length: 36 })
  recoveryProcessVersionId!: string;

  @Column({ type: "varchar2", length: 36 })
  recoveryProcessStepId!: string;

  @Column({ type: "int" })
  stepIndex!: number;

  @Column({ type: "varchar2", length: 32 })
  actionType!: RecoveryActionType;

  @Column({ type: "number", transformer: booleanTransformer })
  success!: boolean;

  @Column({ type: "number", transformer: booleanTransformer })
  allowAdvance!: boolean;

  @Column({ type: "varchar2", length: 2000, nullable: true })
  message!: string | null;

  @Column({ type: "varchar2", length: 255, nullable: true })
  externalReference!: string | null;

  @Column({ type: "varchar2", length: 255 })
  idempotencyKey!: string;

  @CreateDateColumn({ type: "timestamp" })
  attemptedAt!: Date;
}
