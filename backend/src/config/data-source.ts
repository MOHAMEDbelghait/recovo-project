import "reflect-metadata";
import path from "node:path";
import { fileURLToPath } from "node:url";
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
import { RecoveryProcess } from "../entities/RecoveryProcess.js";
import { RecoveryProcessVersion } from "../entities/RecoveryProcessVersion.js";
import { RecoveryProcessStep } from "../entities/RecoveryProcessStep.js";
import { RecoveryStepExecution } from "../entities/RecoveryStepExecution.js";

/**
 * Entities are listed explicitly rather than via glob: under ESM, TypeORM's
 * directory loader cannot resolve compiled/source paths reliably.
 */
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// tsx dev loads .ts source; node production runs compiled .js in dist/
const migrationExtension = import.meta.url.endsWith(".ts") ? "*.ts" : "*.js";

export const AppDataSource = new DataSource({
  type: "oracle",
  host: env.ORACLE_HOST,
  port: env.ORACLE_PORT,
  serviceName: env.ORACLE_SERVICE,
  username: env.ORACLE_USER,
  password: env.ORACLE_PASSWORD,

  // Disabled by default: synchronize can drop columns to match entities and
  // would silently destroy data on a shared database. Use migrations instead.
  synchronize: false,
  logging: env.NODE_ENV === "development" ? ["error", "warn", "schema"] : ["error"],

  entities: [User, Client, Account, Creance, Document, Interaction, BillingSyncLog, AuditLog, Notification, Payment, PaymentImport, RecoveryProcess, RecoveryProcessVersion, RecoveryProcessStep, RecoveryStepExecution],
  migrations: [path.join(__dirname, "..", "migrations", migrationExtension)],
});
