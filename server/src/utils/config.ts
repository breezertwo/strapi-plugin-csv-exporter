import type { Core } from '@strapi/strapi';

import type { CSVExporterPlugin } from './data-format';

export const CONFIG_NAMESPACE = 'csv-exporter';

export type ResolvedCSVExporterConfig = CSVExporterPlugin &
  Required<
    Pick<CSVExporterPlugin, 'config' | 'ignore' | 'excludePrivateFields' | 'escapeFormulas' | 'bom'>
  >;

const readUserConfig = (strapi: Core.Strapi): CSVExporterPlugin => {
  const userConfig = strapi.config.get<unknown>(CONFIG_NAMESPACE);

  return userConfig && typeof userConfig === 'object' ? userConfig : {};
};

export const getPluginConfig = (strapi: Core.Strapi): ResolvedCSVExporterConfig => {
  const userConfig = readUserConfig(strapi);

  return {
    ...userConfig,
    config: userConfig.config ?? {},
    ignore: userConfig.ignore ?? [],
    excludePrivateFields: userConfig.excludePrivateFields ?? false,
    escapeFormulas: userConfig.escapeFormulas ?? true,
    bom: userConfig.bom ?? true,
  };
};

export const isSettingsPageEnabled = (strapi: Core.Strapi): boolean =>
  readUserConfig(strapi).settingsPage !== false;
