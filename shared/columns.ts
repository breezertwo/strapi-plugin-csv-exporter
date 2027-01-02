import { templateFields } from './template';

export interface RelationConfig {
  column: string[];
  relation?: {
    [key: string]: RelationConfig;
  };
}

export interface ColumnConfig {
  columns: string[];
  relation?: {
    [key: string]: RelationConfig;
  };
  order?: string[];
  customColumns?: {
    [key: string]: unknown;
  };
  templateColumns?: {
    [key: string]: string;
  };
}

export interface RelationCells {
  path: string;
  name: string;
  columns: string[];
  cells: string[];
}

/** Use the same header in the editor, the preview and the downloaded file. */
export const columnHeader = (column: string): string =>
  column
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

export const templateConfig = (source: string): Pick<ColumnConfig, 'columns' | 'relation'> => {
  const config: Pick<ColumnConfig, 'columns' | 'relation'> = { columns: [] };

  for (const { path } of templateFields(source)) {
    let columns = config.columns;
    let relations = (config.relation ??= {});

    for (const key of path.slice(0, -1)) {
      const relation = (relations[key] ??= { column: [] });
      columns = relation.column;
      relations = relation.relation ??= {};
    }

    const field = path[path.length - 1];

    if (!columns.includes(field)) {
      columns.push(field);
    }
  }

  return config;
};

// A relation with a single configured column keeps writing to its own key,
// a relation with multiple configured columns is split
export const cellName = (name: string, column: string, columns: string[]): string =>
  columns.length > 1 ? `${name}:${column}` : name;

const flattenRelations = (
  relations: ColumnConfig['relation'] = {},
  parentPath = ''
): { path: string; key: string; columns: string[] }[] =>
  Object.entries(relations).flatMap(([key, relation]) => {
    const path = parentPath ? `${parentPath}:${key}` : key;

    return [
      { path, key, columns: relation.column ?? [] },
      ...flattenRelations(relation.relation, path),
    ];
  });

const exportedFields = (config: ColumnConfig, ignore: string[]): string[] =>
  (config.columns ?? []).filter((column) => !ignore.includes(column));

// Relations are named after their own key, or their full path if that name clashes
export const relationCells = (config: ColumnConfig, ignore: string[] = []): RelationCells[] => {
  const relations = flattenRelations(config.relation);
  const names = [...new Set(exportedFields(config, ignore)), ...relations.map(({ key }) => key)];

  return relations.map(({ path, key, columns }) => {
    const name = names.indexOf(key) === names.lastIndexOf(key) ? key : path;

    return { path, name, columns, cells: columns.map((column) => cellName(name, column, columns)) };
  });
};

export const expectedColumns = (config: ColumnConfig, ignore: string[] = []): string[] => {
  const relations = relationCells(config, ignore);
  const order = [config.order ?? []].flat();

  const columns = [
    ...exportedFields(config, ignore),
    ...relations.flatMap(({ cells }) => cells),
    ...Object.keys(config.customColumns ?? {}),
    ...Object.keys(config.templateColumns ?? {}),
  ];

  const ordered = order.flatMap((entry) => [
    entry,
    ...(relations.find(({ name }) => name === entry)?.cells ?? []).filter(
      (cell) => !order.includes(cell)
    ),
  ]);

  return [...new Set([...ordered.filter((column) => columns.includes(column)), ...columns])];
};

/** Keeps the position of relation columns whose name changes with the selected fields */
export const followRenames = (
  order: string[],
  previous: ColumnConfig,
  next: ColumnConfig,
  ignore: string[] = []
): string[] => {
  const before = relationCells(previous, ignore);
  const after = relationCells(next, ignore);

  const renamed = order.flatMap((entry) => {
    const source = before.find(({ name, cells }) => name === entry || cells.includes(entry));
    if (!source) return [entry];
    const relation = after.find((candidate) => candidate.path === source.path);
    if (!relation) return [];
    if (source.name === entry) return [relation.name];

    // Removing one of two fields shortens the remaining header. Keep the
    // surviving field's position even when the removed field appeared first.
    const field = source.columns[source.cells.indexOf(entry)];
    const index = relation.columns.indexOf(field);
    return index < 0 ? [] : [relation.cells[index]];
  });

  return [...new Set(renamed)];
};
