import "reflect-metadata";
import { DataSource } from "typeorm";
import { env } from "./env.js";
import { Account } from "../entities/Account.js";
import { AuditLog } from "../entities/AuditLog.js";
import { BillingSyncLog } from "../entities/BillingSyncLog.js";
import { Client } from "../entities/Client.js";
import { Creance } from "../entities/Creance.js";
import { Document } from "../entities/Document.js";
import { Interaction } from "../entities/Interaction.js";
import { Notification } from "../entities/Notification.js";
import { Payment } from "../entities/Payment.js";
import { PaymentImport } from "../entities/PaymentImport.js";
import { User } from "../entities/User.js";

/**
 * Entities are listed explicitly rather than via glob: under ESM, TypeORM's
 * directory loader cannot resolve compiled/source paths reliably.
 */
export const AppDataSource = new DataSource({
  type: "oracle",
  host: env.ORACLE_HOST,
  port: env.ORACLE_PORT,
  serviceName: env.ORACLE_SERVICE,
  username: env.ORACLE_USER,
  password: env.ORACLE_PASSWORD,

  // Never enabled outside local dev — synchronize can drop columns to match
  // entities and would silently destroy data on a shared database (rule 37).
  synchronize: env.NODE_ENV === "development",
  logging: env.NODE_ENV === "development" ? ["error", "warn", "schema"] : ["error"],

  entities: [User, Client, Account, Creance, Document, Interaction, BillingSyncLog, AuditLog, Notification, Payment, PaymentImport],
  migrations: ["src/migrations/*.ts"],
});
