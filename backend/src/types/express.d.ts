import type { UserRole } from "../entities/User.js"; 

declare global {
  namespace Express {
    interface Request {
      /** Correlation ID assigned by the requestId middleware (see rule 38). */
      id: string;
      role: UserRole;
    }
  }
}

export {};