import { RouteError } from '#src/common/classes/route-errors.ts';
import HttpStatusCodes from '#src/common/constants/HttpStatusCodes.ts';
import { prisma } from '#src/lib/prisma.ts';
import { callerRoleCodes } from '#src/lib/token.ts';

export async function permissionsOf(header: string | undefined) {
  return permissionsOfRoles(callerRoleCodes(header));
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

export async function sessionOfRoles(roles: string[]) {
  return {
    roles,
    permissions: await permissionsOfRoles(roles),
  };
}

export async function sessionOf(header: string | undefined) {
  return sessionOfRoles(callerRoleCodes(header));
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
