import type { ColumnConfig } from './columns';

export interface ModelDescription {
  label: string;
  fields: string[];
  relations: { name: string; target: string; isList: boolean }[];
}

export interface ModelDescriptions {
  /** The content types an export can be created for */
  contentTypes: { uid: string; label: string; draftAndPublish: boolean }[];
  /** Content types and components by uid */
  models: Record<string, ModelDescription>;
}

export interface ExportDescription {
  id: string;
  uid: string;
  source: 'code' | 'edited' | 'admin';
  label: string;
  config: Omit<ColumnConfig, 'customColumns'> & {
    dropdownLabel?: string;
    expand?: string;
    status?: 'draft' | 'published';
  };
  filter?: Record<string, unknown>;
  customColumns: string[];
  problems: string[];
}

export interface FormatOptions {
  dateFormat?: string;
  dateOnlyFormat?: string;
  timeFormat?: string;
  timeZone?: string;
  bom?: boolean;
}

export interface SettingsDescription {
  exports: ExportDescription[];
  options: FormatOptions;
  defaults: FormatOptions;
  ignore: string[];
}
