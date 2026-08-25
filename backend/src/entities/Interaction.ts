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
import { Creance } from "./Creance.js";
import { User } from "./User.js";
import { decimalTransformer } from "../utils/decimalTransformer.js";
import { dateOnlyTransformer } from "../utils/dateOnlyTransformer.js";

export const INTERACTION_TYPE = [
  "SMS",
  "CALL",
  "EMAIL",
  "VISIT",
  "COURIER",
  "MISE_EN_DEMEURE",
] as const;

export type InteractionType = (typeof INTERACTION_TYPE)[number];

const typeCheck = INTERACTION_TYPE.map((value) => `'${value}'`).join(", ");

@Entity("interactions")
@Check("CHK_INTERACTION_TYPE", `"type" IN (${typeCheck})`)
export class Interaction {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Index()
  @Column({ type: "varchar2", length: 36 })
  clientId!: string;

  @ManyToOne(() => Client, { onDelete: "CASCADE" })
  @JoinColumn({ name: "clientId" })
  client!: Client;

  @Index()
  @Column({ type: "varchar2", length: 36, nullable: true })
  creanceId!: string | null;

  @ManyToOne(() => Creance, { onDelete: "CASCADE", nullable: true })
  @JoinColumn({ name: "creanceId" })
  creance!: Creance | null;

  @Column({ type: "varchar2", length: 16 })
  type!: InteractionType;

  @Column({ type: "varchar2", length: 2000 })
  notes!: string;

  @Column({
    type: "decimal",
    precision: 12,
    scale: 2,
    nullable: true,
    transformer: decimalTransformer,
  })
  promisedAmount!: Decimal | null;

  @Column({ type: "date", nullable: true, transformer: dateOnlyTransformer })
  promisedDate!: Date | null;

  @Column({ type: "varchar2", length: 36 })
  createdByUserId!: string;

  @ManyToOne(() => User, { onDelete: "NO ACTION" })
  @JoinColumn({ name: "createdByUserId" })
  createdByUser!: User;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
