import { PLUGIN_ID } from './pluginId';
import { Initializer } from './components/Initializer';
import { PluginIcon } from './components/PluginIcon';
import { SETTINGS_PERMISSIONS, USAGE_PERMISSIONS } from './permissions';

export default {
  register(app: any) {
    app.addMenuLink({
      to: `plugins/${PLUGIN_ID}`,
      icon: PluginIcon,
      intlLabel: {
        id: `${PLUGIN_ID}.plugin.name`,
        defaultMessage: 'CSV Exporter',
      },
      Component: () => import('./pages/App').then((mod) => ({ default: mod.App })),
      permissions: USAGE_PERMISSIONS,
    });

    app.addSettingsLink('global', {
      id: `${PLUGIN_ID}.settings`,
      to: PLUGIN_ID,
      intlLabel: {
        id: `${PLUGIN_ID}.plugin.name`,
        defaultMessage: 'CSV Exporter',
      },
      Component: () =>
        import('./pages/settings/SettingsPage').then((mod) => ({ default: mod.SettingsPage })),
      permissions: SETTINGS_PERMISSIONS,
    });

    app.registerPlugin({
      id: PLUGIN_ID,
      initializer: Initializer,
      isReady: false,
      name: PLUGIN_ID,
    });
  },

  async registerTrads({ locales }: { locales: string[] }) {
    return Promise.all(
      locales.map(async (locale) => {
        try {
          const { default: data } = await import(`./translations/${locale}.json`);

          return { data, locale };
        } catch {
          return { data: {}, locale };
        }
      })
    );
  },
};
