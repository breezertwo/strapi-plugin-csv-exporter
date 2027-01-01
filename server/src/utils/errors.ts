import { errors } from '@strapi/utils';
import type { Core } from '@strapi/strapi';

import type { ExportDefinition } from './exports';

export const findExport = (
  id: unknown,
  exports: Map<string, ExportDefinition>,
  contentTypes: Core.Strapi['contentTypes']
): ExportDefinition => {
  if (!id) {
    throw new errors.ValidationError('Missing required query parameter "id".');
  }

  const definition = exports.get(id as string);

  if (!definition) {
    throw new errors.ValidationError(
      `"${id}" is not configured for export. Add it to config/csv-exporter.ts.`
    );
  }

  if (!contentTypes[definition.uid]) {
    throw new errors.ValidationError(`Content type "${definition.uid}" does not exist.`);
  }

  return definition;
};

export const isApplicationError = (error: unknown): boolean =>
  error instanceof errors.ApplicationError;
