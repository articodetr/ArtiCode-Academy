// MOD-21 — reading the database's refusals.
import { Prisma } from '../generated/prisma/client.js';

interface DriverCause {
  constraint?: { index?: string };
  originalMessage?: string;
}

/**
 * True for a unique violation of this index. The query engine names fields in `meta.target`; the pg driver adapter
 * reports the index name and the PostgreSQL message under `meta.driverAdapterError.cause` (KI-036) — and for an
 * index on an expression (the name uniques of the grades and sections) the message alone names it.
 */
export function violates(error: unknown, index: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return false;
  const meta = (error.meta ?? {}) as Record<string, unknown>;
  const cause = (meta['driverAdapterError'] as { cause?: DriverCause } | undefined)?.cause;
  const target = meta['target'];
  return [typeof target === 'string' ? target : Array.isArray(target) ? target.join(',') : '', cause?.constraint?.index ?? '', cause?.originalMessage ?? ''].some((part) =>
    part.includes(index),
  );
}

/** True for any unique violation. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}
