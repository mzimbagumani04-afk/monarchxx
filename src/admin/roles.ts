export type AdminRole = 'owner' | 'admin' | 'sub_admin';

const ADMIN_ROLES: readonly AdminRole[] = ['owner', 'admin', 'sub_admin'];

export const isAdminRole = (value: unknown): value is AdminRole =>
  typeof value === 'string' && (ADMIN_ROLES as readonly string[]).includes(value);
