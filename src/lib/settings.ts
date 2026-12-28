import { prisma } from '#src/lib/prisma.ts';

export const SETTING_REGISTRATION_ENABLED = 'registration_enabled';

export async function isRegistrationEnabled(): Promise<boolean> {
  const row = await prisma.siteSetting.findUnique({
    where: { key: SETTING_REGISTRATION_ENABLED },
  });
  if (!row) return true;
  return row.value === 'true';
}

export async function setRegistrationEnabled(enabled: boolean): Promise<boolean> {
  await prisma.siteSetting.upsert({
    where: { key: SETTING_REGISTRATION_ENABLED },
    update: { value: enabled ? 'true' : 'false' },
    create: { key: SETTING_REGISTRATION_ENABLED, value: enabled ? 'true' : 'false' },
  });
  return enabled;
}
