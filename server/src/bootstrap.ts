import type { Core } from '@strapi/strapi';
import { isSettingsPageEnabled } from './utils/config';
import { permissions, settingsPermissions } from './utils/permissions';
import { validatePluginConfig } from './utils/problems';

const bootstrap = async ({ strapi }: { strapi: Core.Strapi }) => {
  await strapi.admin.services.permission.actionProvider.registerMany([
    ...permissions,
    ...(isSettingsPageEnabled(strapi) ? settingsPermissions : []),
  ]);

  await validatePluginConfig(strapi);
};

export default bootstrap;
