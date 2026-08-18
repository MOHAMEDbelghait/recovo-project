import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

export const CLIENT_TYPE = ["INDIVIDUAL", "ORGANIZATION"] as const;

export type ClientType = (typeof CLIENT_TYPE)[number];

const typeCheck = CLIENT_TYPE.map((value) => `'${value}'`).join(", ");

/**
 * One real-world person or organization, grouping one or more créances.
 *
 * No stored financial totals live here on purpose — the grouped total is
 * always computed from the client's Creance rows (SUM(amount)), so it can
 * never go stale between billing imports.
 */
@Entity("clients")
@Check("CHK_CLIENT_TYPE", `"type" IN (${typeCheck})`)
export class Client {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar2", length: 16 })
  type!: ClientType;

  // Populated for INDIVIDUAL only (Nom_Compte / Prenom_Compte).
  @Column({ type: "varchar2", length: 255, nullable: true })
  lastName!: string | null;

  @Column({ type: "varchar2", length: 255, nullable: true })
  firstName!: string | null;

  // Populated for ORGANIZATION only, when Cs_Group resolves which raw column
  // holds the organization name vs the contact name.
  @Column({ type: "varchar2", length: 255, nullable: true })
  organizationName!: string | null;

  @Column({ type: "varchar2", length: 255, nullable: true })
  contactName!: string | null;

  // Fallback for ORGANIZATION rows whose Cs_Group doesn't reliably resolve
  // org name vs contact name — both raw values are stored instead of guessing
  // (nameField1 = Nom_Compte, nameField2 = Prenom_Compte).
  @Column({ type: "varchar2", length: 255, nullable: true })
  nameField1!: string | null;

  @Column({ type: "varchar2", length: 255, nullable: true })
  nameField2!: string | null;

  // Num_Registre — the only grouping key across billing rows (org-only).
  // Oracle unique indexes ignore NULLs, so nullable + unique is safe here.
  @Index({ unique: true })
  @Column({ type: "varchar2", length: 64, nullable: true })
  registryNumber!: string | null;

  @Column({ type: "varchar2", length: 128, nullable: true })
  wilaya!: string | null;

  @Column({ type: "varchar2", length: 500, nullable: true })
  address!: string | null;

  // Not currently used by any business logic (relance track selection is
  // driven by Account.phone only) — captured now per explicit request rather
  // than added piecemeal later. Not populated by today's billing import.
  @Column({ type: "varchar2", length: 255, nullable: true })
  email!: string | null;

  // Birthdate — populated for INDIVIDUAL clients only.
  // NOTICE: This is sensitive personal data (PII). No masking or access-
  // restriction requirement has been specified at this time, so it is stored
  // plainly. If a PII-handling policy is established later, update this column
  // accordingly (masking, access log, etc.).
  @Column({ type: "date", nullable: true })
  birthdate!: Date | null;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
