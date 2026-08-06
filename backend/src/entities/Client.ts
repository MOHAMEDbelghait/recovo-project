import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";

@Entity("clients")
export class Client {
  @PrimaryGeneratedColumn("uuid")
  id!: string;

  @Column({ type: "varchar2", length: 255 })
  fullName!: string;

  @Column({ type: "varchar2", length: 32 })
  phone!: string;

  @Column({ type: "varchar2", length: 255, nullable: true })
  email!: string | null;

  @Column({ type: "varchar2", length: 500, nullable: true })
  address!: string | null;

  @CreateDateColumn({ type: "timestamp" })
  createdAt!: Date;

  @UpdateDateColumn({ type: "timestamp" })
  updatedAt!: Date;
}
