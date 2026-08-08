import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from "typeorm";

@Entity("audit_logs")
export class AuditLog {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index("IDX_AUDIT_USER_ID")
  @Column({ type: "varchar2", length: 128, nullable: true })
  userId!: string | null;

  @Index("IDX_AUDIT_USERNAME")
  @Column({ type: "varchar2", length: 128, nullable: true })
  username!: string | null;

  @Column({ type: "varchar2", length: 100 })
  action!: string;

  @Index("IDX_AUDIT_ENTITY")
  @Column({ type: "varchar2", length: 100 })
  entity!: string;

  @Column({ type: "varchar2", length: 128, nullable: true })
  entityId!: string | null;

  @Column({ type: "varchar2", length: 45, nullable: true })
  ipAddress!: string | null;

  @Column({ type: "varchar2", length: 512, nullable: true })
  userAgent!: string | null;

  @Index("IDX_AUDIT_REQUEST_ID")
  @Column({ type: "varchar2", length: 128, nullable: true })
  requestId!: string | null;

  @Column({
    type: "clob",
    nullable: true,
    transformer: {
      to: (value: Record<string, unknown> | null) =>
        value ? JSON.stringify(value) : null,
      from: (value: string | null) => {
        if (!value) return null;
        try {
          return JSON.parse(value);
        } catch {
          return null;
        }
      },
    },
  })
  payload!: Record<string, unknown> | null;

  @Index("IDX_AUDIT_CREATED_AT")
  @CreateDateColumn({ type: "timestamp with time zone" })
  createdAt!: Date;
}