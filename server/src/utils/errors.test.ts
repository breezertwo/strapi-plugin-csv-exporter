import { describe, expect, it } from 'vitest';
import { errors } from '@strapi/utils';

import { findExport, isApplicationError } from './errors';
import { resolveExports } from './exports';

const uid = 'api::article.article';
const exports = resolveExports(
  { [uid]: { columns: ['title'] }, 'articles-full': { uid, columns: ['title'] } },
  { version: 1 }
);
const contentTypes = { [uid]: { kind: 'collectionType', attributes: {} } } as any;

describe('findExport', () => {
  it.each([[uid], ['articles-full']])('finds %s', (id) => {
    expect(findExport(id, exports, contentTypes)).toMatchObject({ id, uid });
  });

  it.each([
    [undefined, /Missing required query parameter/],
    ['', /Missing required query parameter/],
    ['api::secret.secret', /"api::secret\.secret" is not configured for export/],
    ['constructor', /is not configured for export/],
  ])('rejects %p with an error Strapi maps to a 400', (id, message) => {
    const find = () => findExport(id, exports, contentTypes);

    expect(find).toThrow(message);
    expect(find).toThrow(errors.ValidationError);
  });

  it('rejects a configured content type that does not exist', () => {
    expect(() => findExport('articles-full', exports, {} as any)).toThrow(
      /"api::article\.article" does not exist/
    );
  });
});

describe('isApplicationError', () => {
  it.each([
    [new errors.ValidationError('nope')],
    [new errors.NotFoundError('nope')],
    [new errors.ForbiddenError('nope')],
  ])('recognizes %o', (error) => {
    expect(isApplicationError(error)).toBe(true);
  });

  it.each([[new Error('boom')], [new TypeError('boom')], ['boom'], [null], [undefined]])(
    'does not claim %p',
    (value) => {
      expect(isApplicationError(value)).toBe(false);
    }
  );
});
