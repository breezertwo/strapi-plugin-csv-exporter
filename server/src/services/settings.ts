import { randomUUID } from 'node:crypto';

import { errors } from '@strapi/utils';
import type { Core } from '@strapi/strapi';

import {
  DEFAULT_FORMATS,
  EDITABLE_FIELDS,
  EDITABLE_OPTIONS,
  codeDefinition,
  describeModels,
  exportLabel,
  findProblems,
  getPluginConfig,
  mergeSettings,
  parseAdminExport,
  parseEdit,
  parseNewExport,
  parseOptions,
  pick,
  readSettings,
  writeSettings,
  type ExportDefinition,
  type SavedSettings,
} from '../utils';

const settings = ({ strapi }: { strapi: Core.Strapi }) => {
  const describe = (definition: ExportDefinition, ignore: string[]) => {
    const { id, uid, source, config } = definition;

    return {
      id,
      uid,
      source,
      label: exportLabel(definition, strapi.contentTypes[uid]?.info?.displayName),
      config: pick(config, EDITABLE_FIELDS),
      filter: config.filter,
      customColumns: Object.keys(config.customColumns ?? {}),
      problems: findProblems(strapi, definition, ignore).map(({ message }) => message),
    };
  };

  const assertValid = (definition: ExportDefinition, ignore: string[]) => {
    const inCode = definition.code
      ? findProblems(strapi, codeDefinition(definition.id, definition.code), ignore)
      : [];
    const problems = findProblems(strapi, definition, ignore).filter(
      ({ message }) => !inCode.some((problem) => problem.message === message)
    );

    if (problems.length > 0) {
      throw new errors.ValidationError(problems.map(({ message }) => message).join(' '));
    }
  };

  const saveExport = async (id: string, next: SavedSettings) => {
    const { exports, ignore } = mergeSettings(getPluginConfig(strapi), next);
    const definition = exports.get(id);

    assertValid(definition, ignore);
    await writeSettings(strapi, next);

    return describe(definition, ignore);
  };

  const findDefinition = (id: string, saved: SavedSettings): ExportDefinition => {
    const definition = mergeSettings(getPluginConfig(strapi), saved).exports.get(id);

    if (!definition) {
      throw new errors.NotFoundError(`Export "${id}" does not exist.`);
    }

    return definition;
  };

  return {
    async find() {
      const code = getPluginConfig(strapi);
      const saved = await readSettings(strapi);
      const { exports, ignore } = mergeSettings(code, saved);

      return {
        exports: [...exports.values()].map((definition) => describe(definition, ignore)),
        options: saved.options ?? {},
        defaults: { ...DEFAULT_FORMATS, ...pick(code, EDITABLE_OPTIONS) },
        ignore,
      };
    },

    async findModels() {
      const code = getPluginConfig(strapi);
      const { exports } = mergeSettings(code, await readSettings(strapi));

      return describeModels(strapi, {
        excludePrivateFields: code.excludePrivateFields,
        include: [...exports.values()].map(({ uid }) => uid),
      });
    },

    async createExport(body: unknown) {
      const entry = await parseNewExport(body);
      const saved = await readSettings(strapi);
      const id = randomUUID();

      return saveExport(id, { ...saved, exports: { ...saved.exports, [id]: entry } });
    },

    async updateExport(id: string, body: unknown) {
      const saved = await readSettings(strapi);
      const { source, uid } = findDefinition(id, saved);

      if (source === 'admin') {
        const entry = { ...(await parseAdminExport(body)), uid };

        return saveExport(id, { ...saved, exports: { ...saved.exports, [id]: entry } });
      }

      return saveExport(id, { ...saved, edits: { ...saved.edits, [id]: await parseEdit(body) } });
    },

    async deleteExport(id: string) {
      const saved = await readSettings(strapi);
      const { source } = findDefinition(id, saved);

      if (source === 'code') {
        throw new errors.ValidationError(
          `"${id}" is defined in config/csv-exporter.ts and has no changes to reset.`
        );
      }

      const { [id]: _edit, ...edits } = saved.edits ?? {};
      const { [id]: _export, ...exports } = saved.exports ?? {};

      await writeSettings(strapi, { ...saved, edits, exports });
    },

    async updateOptions(body: unknown) {
      const options = await parseOptions(body);

      await writeSettings(strapi, { ...(await readSettings(strapi)), options });

      return options;
    },
  };
};

export default settings;
