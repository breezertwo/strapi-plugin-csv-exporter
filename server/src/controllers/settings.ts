import type { Core } from '@strapi/strapi';
import type { Context } from 'koa';

const settings = ({ strapi }: { strapi: Core.Strapi }) => {
  const service = () => strapi.plugin('csv-exporter').service('settings');

  return {
    async find(ctx: Context) {
      ctx.body = await service().find();
    },
    async findModels(ctx: Context) {
      ctx.body = await service().findModels();
    },

    async createExport(ctx: Context) {
      ctx.body = await service().createExport(ctx.request.body);
      ctx.status = 201;
    },
    async updateExport(ctx: Context) {
      ctx.body = await service().updateExport(ctx.params.id, ctx.request.body);
    },
    async deleteExport(ctx: Context) {
      await service().deleteExport(ctx.params.id);
      ctx.status = 204;
    },
    async updateOptions(ctx: Context) {
      ctx.body = await service().updateOptions(ctx.request.body);
    },
  };
};

export default settings;
