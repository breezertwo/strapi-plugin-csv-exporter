import type { Core } from '@strapi/strapi';

import type { ModelDescription, ModelDescriptions } from '../../../shared/settings';
import { isLocalizedContentType } from './locale';
import { isExcluded, isManagedContentType, relatedModel } from './permissions';
import {
  HIDDEN_BUT_EXPORTABLE,
  IMPLICIT_COLUMNS,
  RELATION_TYPES,
  isListAttribute,
} from './problems';

// Strapi removes every other field of an admin user from its responses
const ADMIN_USER_FIELDS = ['id', 'firstname', 'lastname', 'username', 'email', 'isActive'];

const isContentType = (model: any): boolean => model?.modelType === 'contentType';

const isSelectable = (model: any): boolean =>
  Boolean(model) &&
  (!isContentType(model) ||
    isManagedContentType(model) ||
    HIDDEN_BUT_EXPORTABLE.includes(model.uid));

const describeModel = (
  strapi: Core.Strapi,
  model: any,
  excludePrivateFields: boolean
): ModelDescription => {
  const attributes = Object.entries<any>(model.attributes ?? {}).filter(
    ([name, attribute]) =>
      name !== 'localizations' &&
      (name !== 'locale' || isLocalizedContentType(strapi, model.uid)) &&
      attribute.type !== 'dynamiczone' &&
      !isExcluded(attribute, excludePrivateFields) &&
      !model.config?.attributes?.[name]?.hidden
  );
  const fields = attributes
    .filter(([, { type }]) => !RELATION_TYPES.includes(type))
    .map(([name]) => name);

  return {
    label: model.info?.displayName ?? model.uid,
    fields: [...(isContentType(model) ? IMPLICIT_COLUMNS : ['id']), ...fields].filter(
      (name) => model.uid !== 'admin::user' || ADMIN_USER_FIELDS.includes(name)
    ),
    relations: attributes
      .map(([name, attribute]) => ({ name, attribute, target: relatedModel(strapi, attribute) }))
      .filter(
        ({ attribute, target }) =>
          RELATION_TYPES.includes(attribute.type) &&
          model.uid !== 'admin::user' &&
          isSelectable(target)
      )
      .map(({ name, attribute, target }) => ({
        name,
        target: target.uid,
        isList: isListAttribute(attribute),
      })),
  };
};

export const describeModels = (
  strapi: Core.Strapi,
  { excludePrivateFields, include }: { excludePrivateFields: boolean; include: string[] }
): ModelDescriptions => {
  const contentTypes = Object.values<any>(strapi.contentTypes);
  const models = [
    ...contentTypes.filter((model) => isSelectable(model) || include.includes(model.uid)),
    ...Object.values<any>(strapi.components),
  ];

  return {
    contentTypes: contentTypes
      .filter((model) => model.kind === 'collectionType')
      .filter((model) => isManagedContentType(model) || include.includes(model.uid))
      .map((model) => ({
        uid: model.uid,
        label: model.info?.displayName ?? model.uid,
        draftAndPublish: Boolean(model.options?.draftAndPublish),
      }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    models: Object.fromEntries(
      models.map((model) => [model.uid, describeModel(strapi, model, excludePrivateFields)])
    ),
  };
};
