import { randomBytes } from 'node:crypto';

export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (days: number, from = new Date()) => new Date(from.getTime() + days * 86_400_000).toISOString().slice(0, 10);
export const isPast = (ymd?: string | null) => !!ymd && ymd < today();

export function slugify(value: string) {
  const base = value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${base || 'work'}-${randomBytes(3).toString('hex')}`;
}

export interface Page<T> { items: T[]; total: number; page: number; limit: number; pages: number }
export function paginate<T>(items: T[], total: number, page: number, limit: number): Page<T> {
  return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
}

/** Normalise free-text lists from the UI (trim, drop blanks, de-duplicate case-insensitively). */
export function cleanList(values: string[] = []) {
  const seen = new Set<string>();
  return values.map(v => v.trim()).filter(v => {
    const key = v.toLowerCase();
    if (!v || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
