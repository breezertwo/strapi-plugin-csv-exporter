const settingsRoute = (method: string, path: string, action: string) => ({
  method,
  path: `/settings${path}`,
  handler: `settings.${action}`,
  config: {
    policies: [
      'admin::isAuthenticatedAdmin',
      {
        name: 'plugin::content-manager.hasPermissions',
        config: { actions: ['plugin::csv-exporter.settings.manage'] },
      },
    ],
  },
});

export default [
  {
    method: 'GET',
    path: '/dropdownvalues',
    handler: 'controller.getDropdownValues',
    config: {
      policies: [
        'admin::isAuthenticatedAdmin',
        {
          name: 'plugin::content-manager.hasPermissions',
          config: { actions: ['plugin::csv-exporter.usage'] },
        },
      ],
    },
  },
  {
    method: 'GET',
    path: '/tabledata',
    handler: 'controller.getTableData',
    config: {
      policies: [
        'admin::isAuthenticatedAdmin',
        {
          name: 'plugin::content-manager.hasPermissions',
          config: { actions: ['plugin::csv-exporter.usage'] },
        },
      ],
    },
  },
  {
    method: 'GET',
    path: '/download',
    handler: 'controller.downloadCSV',
    config: {
      policies: [
        'admin::isAuthenticatedAdmin',
        {
          name: 'plugin::content-manager.hasPermissions',
          config: { actions: ['plugin::csv-exporter.usage'] },
        },
      ],
    },
  },
  settingsRoute('GET', '', 'find'),
  settingsRoute('GET', '/models', 'findModels'),
  settingsRoute('PUT', '/options', 'updateOptions'),
  settingsRoute('POST', '/exports', 'createExport'),
  settingsRoute('PUT', '/exports/:id', 'updateExport'),
  settingsRoute('DELETE', '/exports/:id', 'deleteExport'),
];
