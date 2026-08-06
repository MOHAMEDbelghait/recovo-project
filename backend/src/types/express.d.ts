declare global {
  namespace Express {
    interface Request {
      /** Correlation ID assigned by the requestId middleware (see rule 38). */
      id: string;
    }
  }
}

export {};
