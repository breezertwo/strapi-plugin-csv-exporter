import { useEffect, useState } from 'react';
import { Page, useFetchClient } from '@strapi/strapi/admin';
import { Route, Routes } from 'react-router-dom';

import type { ModelDescriptions, SettingsDescription } from '../../../../shared/settings';
import { SETTINGS_PERMISSIONS } from '../../permissions';
import { ExportEditor } from './ExportEditor';
import { ExportList } from './ExportList';
import { FormatSettings } from './FormatSettings';

export interface SettingsProps {
  settings: SettingsDescription;
  models: ModelDescriptions;
  onChange: () => Promise<void>;
}

const SettingsRoutes = () => {
  const { get } = useFetchClient();
  const [settings, setSettings] = useState<SettingsDescription>();
  const [models, setModels] = useState<ModelDescriptions>();
  const [isError, setIsError] = useState(false);

  const load = async () => {
    try {
      const [settings, models] = await Promise.all([
        get<SettingsDescription>('/csv-exporter/settings'),
        get<ModelDescriptions>('/csv-exporter/settings/models'),
      ]);

      setModels(models.data);
      setSettings(settings.data);
    } catch (error) {
      console.error('Error fetching the export settings:', error);
      setIsError(true);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (isError) {
    return <Page.Error />;
  }

  if (!settings || !models) {
    return <Page.Loading />;
  }

  const props = { settings, models, onChange: load };

  return (
    <Routes>
      <Route index element={<ExportList {...props} />} />
      <Route path="formats" element={<FormatSettings settings={settings} onChange={load} />} />
      <Route path="new" element={<ExportEditor {...props} />} />
      <Route path="exports/:id" element={<ExportEditor {...props} />} />
      <Route path="*" element={<Page.Error />} />
    </Routes>
  );
};

const SettingsPage = () => (
  <Page.Protect permissions={SETTINGS_PERMISSIONS}>
    <SettingsRoutes />
  </Page.Protect>
);

export { SettingsPage };
