import type { Core } from '@strapi/strapi';

import type { CSVExporterPlugin } from './data-format';

export const CONFIG_NAMESPACE = 'csv-exporter';

export type ResolvedCSVExporterConfig = CSVExporterPlugin &
  Required<Pick<CSVExporterPlugin, 'ignore' | 'excludePrivateFields' | 'escapeFormulas' | 'bom'>>;

export class MissingConfigError extends Error {
  constructor() {
    super(
      `Missing or invalid "config/${CONFIG_NAMESPACE}.ts": it must export an object with a "config" key. ` +
        `See https://github.com/breezertwo/strapi-plugin-csv-exporter#-quick-start`
    );
    this.name = 'MissingConfigError';
  }
}

export const getPluginConfig = (strapi: Core.Strapi): ResolvedCSVExporterConfig => {
  const userConfig = strapi.config.get<CSVExporterPlugin | undefined>(CONFIG_NAMESPACE);

  if (!userConfig || typeof userConfig !== 'object' || !userConfig.config) {
    throw new MissingConfigError();
  }

  return {
    ...userConfig,
    ignore: userConfig.ignore ?? [],
    excludePrivateFields: userConfig.excludePrivateFields ?? false,
    escapeFormulas: userConfig.escapeFormulas ?? true,
    bom: userConfig.bom ?? true,
  };
};

export const isSettingsPageEnabled = (strapi: Core.Strapi): boolean =>
  strapi.config.get<CSVExporterPlugin | undefined>(CONFIG_NAMESPACE)?.settingsPage !== false;
