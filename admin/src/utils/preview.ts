export interface TableData {
  columns: string[];
  data: Array<Record<string, unknown>>;
  count: number;
  expandedFrom?: number;
}

export const previewCount = ({ count, data, expandedFrom }: TableData): string => {
  const entries = count === 1 ? '1 entry' : `${count.toLocaleString()} entries`;
  if (expandedFrom === undefined) return entries;

  const rows = data.length === 1 ? '1 row' : `${data.length.toLocaleString()} rows`;
  if (!count) return rows;
  const source =
    expandedFrom === count ? entries : `${expandedFrom.toLocaleString()} of ${entries}`;
  return `${rows} from ${source}`;
};
