import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { prisma } from '#src/lib/prisma.ts';
import { isRegistrationEnabled } from '#src/lib/settings.ts';
import { readAuthToken } from '#src/lib/token.ts';

export type PublicUser = {
  id: string;
  username: string;
  displayName: string;
  email: string;
  bio: string;
  avatarConfig: string;
  roleCode: string;
};

export async function resolveCaller(header: string | undefined): Promise<{
  user: PublicUser | null;
  roles: string[];
}> {
  const payload = readAuthToken(header);
  if (!payload) return { user: null, roles: ['guest'] };
  const row = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      username: true,
      displayName: true,
      email: true,
      bio: true,
      avatarConfig: true,
      roleCode: true,
      active: true,
    },
  });
  if (!row || !row.active) return { user: null, roles: ['guest'] };
  return {
    user: {
      id: row.id,
      username: row.username,
      displayName: row.displayName || row.username,
      email: row.email ?? '',
      bio: row.bio ?? '',
      avatarConfig: row.avatarConfig ?? '',
      roleCode: row.roleCode,
    },
    roles: [row.roleCode],
  };
}

export async function permissionsOfRoles(roles: string[]) {
  const items = await prisma.menu.findMany({
    where: {
      permissionCode: { not: '' },
      roles: { some: { role: { code: { in: roles } } } },
    },
    select: { permissionCode: true },
  });
  return [...new Set(items.map((item) => item.permissionCode))];
}

export async function permissionsOf(header: string | undefined) {
  const { roles } = await resolveCaller(header);
  return permissionsOfRoles(roles);
}

export async function sessionOfRoles(roles: string[], user: PublicUser | null = null) {
  const [permissions, registrationEnabled] = await Promise.all([
    permissionsOfRoles(roles),
    isRegistrationEnabled(),
  ]);
  return {
    user,
    roles,
    permissions,
    registrationEnabled,
  };
}

export async function sessionOf(header: string | undefined) {
  const { user, roles } = await resolveCaller(header);
  return sessionOfRoles(roles, user);
}

export async function hasPermission(header: string | undefined, ...codes: string[]) {
  if (codes.length === 0) return true;
  const owned = await permissionsOf(header);
  return codes.some((code) => owned.includes(code));
}

export async function assertPermission(header: string | undefined, ...codes: string[]) {
  if (await hasPermission(header, ...codes)) return;
  throw new RouteError(HttpStatusCodes.FORBIDDEN, '没有权限');
}
