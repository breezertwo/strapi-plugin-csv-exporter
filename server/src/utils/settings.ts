import { TZDate } from '@date-fns/tz';
import { validateYupSchema, yup } from '@strapi/utils';
import type { Core, UID } from '@strapi/strapi';
import { format } from 'date-fns';

import { CONFIG_NAMESPACE } from './config';
import type { ContentTypeConfig, CSVExporterPlugin } from './data-format';

export const EDITABLE_OPTIONS = [
  'dateFormat',
  'dateOnlyFormat',
  'timeFormat',
  'timeZone',
  'bom',
] as const satisfies (keyof CSVExporterPlugin)[];

export const EDITABLE_FIELDS = [
  'dropdownLabel',
  'columns',
  'relation',
  'templateColumns',
  'expand',
  'order',
  'status',
] as const satisfies (keyof ContentTypeConfig)[];

export type SavedOptions = Pick<CSVExporterPlugin, (typeof EDITABLE_OPTIONS)[number]>;
export type SavedExport = Pick<ContentTypeConfig, (typeof EDITABLE_FIELDS)[number]>;
export type SavedAdminExport = SavedExport & { uid: UID.ContentType };

export interface SavedSettings {
  version: 1;
  options?: SavedOptions;
  edits?: Record<string, SavedExport>;
  exports?: Record<string, SavedAdminExport>;
}

const settingsStore = (strapi: Core.Strapi) =>
  strapi.store({ type: 'plugin', name: CONFIG_NAMESPACE, key: 'settings' });

export const readSettings = async (strapi: Core.Strapi): Promise<SavedSettings> =>
  ((await settingsStore(strapi).get({})) as SavedSettings | null) ?? { version: 1 };

export const writeSettings = async (strapi: Core.Strapi, value: SavedSettings): Promise<void> =>
  settingsStore(strapi).set({ value });

const doesNotThrow = (run: () => unknown): boolean => {
  try {
    run();
    return true;
  } catch {
    return false;
  }
};

const text = () => yup.string().matches(/\S/, '${path} must not be blank');

const names = () => yup.array().of(text().required());

const dateFormat = () =>
  text().test(
    'date-format',
    '${path} is not a valid date format',
    (value) => value === undefined || doesNotThrow(() => format(new Date(), value))
  );

const recordOf = (entry: () => any): any =>
  yup.lazy((value: unknown) =>
    value === undefined
      ? yup.mixed()
      : yup.object(
          Object.fromEntries(
            Object.keys(value ?? {}).map((key) => [key, /\S/.test(key) ? entry() : blankName])
          )
        )
  );

const blankName = yup.mixed().test('blank-name', 'Names must not be blank', () => false);

const relations = (): any =>
  recordOf(() => yup.object({ column: names().required(), relation: relations() }).noUnknown());

const editSchema = yup
  .object({
    dropdownLabel: text(),
    columns: names().min(1).required(),
    relation: relations(),
    templateColumns: recordOf(() => text().max(2000).required()),
    expand: text(),
    order: names(),
    status: yup.string().oneOf(['draft', 'published']),
  })
  .required()
  .noUnknown();

const adminExportSchema = editSchema.shape({ dropdownLabel: text().required() });

const optionsSchema = yup
  .object({
    dateFormat: dateFormat(),
    dateOnlyFormat: dateFormat(),
    timeFormat: dateFormat(),
    timeZone: text().test(
      'time-zone',
      '${path} must be an IANA time zone or a UTC offset',
      (value) =>
        value === undefined ||
        doesNotThrow(() => format(new TZDate(new Date().toISOString(), value), 'HH:mm'))
    ),
    bom: yup.boolean(),
  })
  .required()
  .noUnknown();

export const parseEdit = (body: unknown) =>
  validateYupSchema(editSchema)(body) as Promise<SavedExport>;

export const parseAdminExport = (body: unknown) =>
  validateYupSchema(adminExportSchema)(body) as Promise<SavedExport>;

export const parseNewExport = (body: unknown) =>
  validateYupSchema(adminExportSchema.shape({ uid: text().required() }))(
    body
  ) as Promise<SavedAdminExport>;

export const parseOptions = (body: unknown) =>
  validateYupSchema(optionsSchema)(body) as Promise<SavedOptions>;
