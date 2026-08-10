import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from "typeorm";
import { Creance } from "./Creance.js";
import { User } from "./User.js";

@Entity("documents")
export class Document {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column({ type: "varchar2", length: 36 })
  creanceId!: string;

  @ManyToOne(() => Creance, { onDelete: "CASCADE" })
  @JoinColumn({ name: "creanceId" })
  creance!: Creance;

  @Column({ type: "varchar2", length: 500 })
  filerPath!: string;

  @Column({ type: "varchar2", length: 255 })
  originalFilename!: string;

  @Column({ type: "varchar2", length: 128 })
  contentType!: string;

  @Column({ type: "number" })
  size!: number;

  @Column({ type: "varchar2", length: 36, nullable: true })
  uploadedByUserId!: string | null;

  @ManyToOne(() => User, { onDelete: "SET NULL", nullable: true })
  @JoinColumn({ name: "uploadedByUserId" })
  uploadedByUser!: User | null;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;
}
