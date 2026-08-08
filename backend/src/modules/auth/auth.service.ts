import ldap from "ldapjs";
import { AppDataSource } from "../../config/data-source.js";
import { User } from "../../entities/User.js";
import { AppError } from "../../utils/AppError.js";
import { signToken } from "../../utils/jwt.js";
import { env } from "../../config/env.js";
import { logger } from "../../utils/logger.js";

// Builds the bind DN from config, not a hardcoded format — this is the
// switch point that lets AD_URL/AD_BIND_FORMAT alone decide whether we're
// talking to real AD or the local fake server. No code branching on
// environment anywhere else in this file.
const buildBindDn = (username: string): string => {
  if (env.AD_BIND_FORMAT === "dn") {
    // Matches scripts/fake-ad-server.ts, which registers its route on
    // AD_BASE_DN and expects a real hierarchical DN, not a flat UPN string.
    return `uid=${username},${env.AD_BASE_DN}`;
  }
  // Real AD accepts this UPN-style bind directly — no directory search needed first.
  return `${username}@${env.AD_DOMAIN}`;
};

const verifyAdCredentialsReal = (username: string, password: string): Promise<boolean> => {
  return new Promise((resolve) => {
    const client = ldap.createClient({ url: env.AD_URL, timeout: 5000, connectTimeout: 5000 });
    const bindDn = buildBindDn(username);

    client.bind(bindDn, password, (err) => {
      client.unbind();
      resolve(!err);
    });

    client.on("error", () => resolve(false));
  });
};

// --- App-layer mock (optional, faster than even the fake network server) ---
// Just usernames — no per-user passwords stored, matching how the real
// whitelist (User entity) is also username-only. One shared mock password
// for everyone, so a wrong password still gets rejected without needing to
// track individual credentials.
const MOCK_AD_USERNAMES = ["admin", "m.belghait", "johndoe"];

const verifyAdCredentialsMock = async (username: string, password: string): Promise<boolean> => {
  return MOCK_AD_USERNAMES.includes(username) && password === env.AD_MOCK_PASSWORD;
};

export const verifyAdCredentials = (username: string, password: string): Promise<boolean> => {
  if (env.AD_MOCK_MODE) {
    logger.warn(`AD_MOCK_MODE is on — "${username}" verified against the local mock list, not a real bind`);
    return verifyAdCredentialsMock(username, password);
  }
  // Whether this hits the fake ldapjs server or real AD depends entirely
  // on AD_URL/AD_BIND_FORMAT — this function itself never changes.
  return verifyAdCredentialsReal(username, password);
};

export const login = async (username: string, password: string) => {
  const adValid = await verifyAdCredentials(username, password);
  if (!adValid) {
    throw new AppError("Invalid username or password", 401);
  }

  // AD (real, fake, or mock) accepted the credentials — now check OUR
  // whitelist. Valid AD login does not imply access to this platform.
  const userRepo = AppDataSource.getRepository(User);
  const user = await userRepo.findOne({ where: { username } });

  if (!user || !user.isActive) {
    logger.warn(`AD-authenticated user "${username}" is not whitelisted or is inactive`);
    throw new AppError("You are not authorized to access this platform", 403);
  }

  const token = signToken({ userId: user.id, username: user.username, role: user.role });

  return {
    token,
    user: { id: user.id, username: user.username, role: user.role },
  };
};