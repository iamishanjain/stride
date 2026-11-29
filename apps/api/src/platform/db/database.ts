/** What the rest of the application may ask of the database layer. Keeps services free of Prisma types. */
export interface DatabaseHealth {
  /** Resolves when the database answers; rejects otherwise. */
  ping(): Promise<void>;
}

export interface Database extends DatabaseHealth {
  close(): Promise<void>;
}
