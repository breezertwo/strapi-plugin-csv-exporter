import { describe, expect, it } from 'vitest';
import type { Core } from '@strapi/strapi';

import { MissingConfigError, getPluginConfig } from './config';

const fakeStrapi = (userConfig: unknown) =>
  ({ config: { get: () => userConfig } }) as unknown as Core.Strapi;

describe('getPluginConfig', () => {
  const minimal = { config: { 'api::article.article': { columns: ['title'] } } };

  it.each([[undefined], [null], [{}], ['not an object'], [{ ignore: [] }]])(
    'throws MissingConfigError for %p',
    (userConfig) => {
      expect(() => getPluginConfig(fakeStrapi(userConfig))).toThrow(MissingConfigError);
    }
  );

  it('names the config file in the error message', () => {
    expect(() => getPluginConfig(fakeStrapi(undefined))).toThrow(/config\/csv-exporter\.ts/);
  });

  it('defaults ignore to an empty array', () => {
    expect(getPluginConfig(fakeStrapi(minimal)).ignore).toEqual([]);
  });

  it('defaults escapeFormulas to true', () => {
    expect(getPluginConfig(fakeStrapi(minimal)).escapeFormulas).toBe(true);
  });

  it('keeps explicitly provided values', () => {
    const resolved = getPluginConfig(
      fakeStrapi({ ...minimal, ignore: ['secret'], escapeFormulas: false })
    );

    expect(resolved.ignore).toEqual(['secret']);
    expect(resolved.escapeFormulas).toBe(false);
  });

  it('leaves dateFormat and timeZone unset so the request timezone can win', () => {
    const resolved = getPluginConfig(fakeStrapi(minimal));

    expect(resolved.dateFormat).toBeUndefined();
    expect(resolved.timeZone).toBeUndefined();
  });

  it('passes the content type config through untouched', () => {
    expect(getPluginConfig(fakeStrapi(minimal)).config).toEqual(minimal.config);
  });
});

describe('bom option', () => {
  const minimal = { config: { 'api::article.article': { columns: ['title'] } } };

  it('defaults to true so Excel reads UTF-8 correctly', () => {
    expect(getPluginConfig(fakeStrapi(minimal)).bom).toBe(true);
  });

  it('can be disabled', () => {
    expect(getPluginConfig(fakeStrapi({ ...minimal, bom: false })).bom).toBe(false);
  });
});
