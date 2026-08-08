/**
 * Run once, manually, to bootstrap the first ADMIN account:
 *   npx tsx src/scripts/seedAdmin.ts <username>
 *
 * You'll be prompted for that user's AD/Windows password. It's used ONLY
 * to confirm the account genuinely exists and authenticates (via the same
 * verifyAdCredentials logic real login uses — real AD, the fake ldapjs
 * server, or AD_MOCK_MODE, whichever is currently configured) — the
 * password itself is never stored. This only works for bootstrapping your
 * OWN account, since you're the one person who actually knows it.
 *
 * After this, all further user management (creating SUPER_USER / USER
 * accounts, or additional admins) happens through the app itself via
 * modules/users, gated to ADMIN by rbac.middleware. Those endpoints do
 * NOT re-verify against AD at creation time — the admin adding a
 * coworker's account doesn't know their password. A wrong/typo'd
 * username there just means that person's login will always fail,
 * which is a safe failure mode, not something worth building AD-search
 * infrastructure (a service account) for right now.
 *
 * This script intentionally has no HTTP route — it must be run directly
 * against the DB by someone with server access, not exposed as an endpoint.
 */
import "dotenv/config";
import * as readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { AppDataSource } from "../config/data-source.js";
import { User, UserRole } from "../entities/User.js";
import { logger } from "../utils/logger.js";
import { verifyAdCredentials } from "../modules/auth/auth.service.js";

const username = process.argv[2];

if (!username) {
  logger.error("Usage: npx tsx src/scripts/seedAdmin.ts <username>");
  process.exit(1);
}

const promptPassword = async (): Promise<string> => {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  // Plain readline echoes input to the terminal — fine for a one-off local
  // script run by a developer, but swap in a masked-input library (e.g.
  // "prompts") if this ever needs to be run somewhere less private.
  const password = await rl.question(`AD/Windows password for "${username}": `);
  rl.close();
  return password;
};

const run = async () => {
  await AppDataSource.initialize();
  const userRepo = AppDataSource.getRepository(User);

  const existing = await userRepo.findOne({ where: { username } });
  if (existing) {
    logger.warn(`User "${username}" already exists with role ${existing.role} — no changes made.`);
    await AppDataSource.destroy();
    return;
  }

  const password = await promptPassword();

  const valid = await verifyAdCredentials(username, password);
  if (!valid) {
    logger.error(
      `Could not verify "${username}" — no account created. Check the username/password and your AD_URL / AD_BIND_FORMAT config.`,
    );
    await AppDataSource.destroy();
    process.exit(1);
  }

  const admin = userRepo.create({ username, role: UserRole.ADMIN, isActive: true });
  await userRepo.save(admin);

  logger.info(`Created ADMIN user "${username}" — verified successfully, ready to log in normally.`);
  await AppDataSource.destroy();
};

run().catch((err) => {
  logger.error("Failed to seed admin user", err);
  process.exit(1);
});