import { useEffect, useState } from 'react';
import { Layouts, Page, useFetchClient, useNotification, useRBAC } from '@strapi/strapi/admin';
import {
  Box,
  Button,
  EmptyStateLayout,
  Field,
  Flex,
  LinkButton,
  Loader,
  SingleSelect,
  SingleSelectOption,
  Status,
  Typography,
} from '@strapi/design-system';
import { Cog, Download, Plus } from '@strapi/icons';
import { format } from 'date-fns';
import { Link, useSearchParams } from 'react-router-dom';

import { Preview } from '../components/Preview';
import { SETTINGS_PERMISSIONS } from '../permissions';
import type { TableData } from '../utils/preview';
import { useErrorMessage } from '../utils/useErrorMessage';

interface Option {
  label: string;
  value: string;
}

interface ExportOption extends Option {
  localized?: boolean;
  fileName: string;
}

interface DropDownValues {
  locales: Option[];
  contentTypes: ExportOption[];
  defaultLocale?: string;
}

const HomePage = () => {
  const { get } = useFetchClient();
  const { allowedActions } = useRBAC(SETTINGS_PERMISSIONS);
  const getErrorMessage = useErrorMessage();
  const [options, setOptions] = useState<DropDownValues>();
  const [error, setError] = useState('');
  const [params, setParams] = useSearchParams();
  const id = params.get('export');
  const selected = options?.contentTypes.find((option) => option.value === id);
  const locale = options?.locales.find((option) => option.value === params.get('locale'));

  const setOption = (key: 'export' | 'locale', value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    get<DropDownValues>('/csv-exporter/dropdownvalues')
      .then(({ data }) => setOptions(data))
      .catch((reason) => setError(getErrorMessage(reason)));
  }, []);

  if (!options && !error) return <Page.Loading />;

  return (
    <Page.Main>
      <Page.Title>CSV Exporter</Page.Title>
      <Layouts.Header
        title="CSV Exporter"
        subtitle="Choose a saved export to preview the data and download a CSV."
        primaryAction={
          allowedActions.canManage && (
            <LinkButton
              tag={Link}
              to="/settings/csv-exporter"
              size="S"
              startIcon={<Cog />}
              variant="tertiary"
            >
              Manage exports
            </LinkButton>
          )
        }
      />
      <Layouts.Content>
        {error && (
          <Status variant="danger">
            <Typography>{error}</Typography>
          </Status>
        )}
        {options &&
          (options.contentTypes.length === 0 ? (
            <EmptyStateLayout
              content={
                allowedActions.canManage
                  ? 'No exports are available to you. Create an export for a content type you can read.'
                  : 'No exports are available to you. Ask an administrator to set up an export or check your access.'
              }
              action={
                allowedActions.canManage && (
                  <LinkButton tag={Link} to="/settings/csv-exporter/new" startIcon={<Plus />}>
                    Create export
                  </LinkButton>
                )
              }
            />
          ) : (
            <ExportView
              key={selected?.value}
              options={options}
              selected={selected}
              locale={locale?.value ?? options.defaultLocale ?? options.locales[0]?.value ?? ''}
              onLocaleChange={(value) => setOption('locale', value)}
              unavailable={Boolean(id && !selected)}
              onSelect={(value) => setOption('export', value)}
            />
          ))}
      </Layouts.Content>
    </Page.Main>
  );
};

interface ExportViewProps {
  options: DropDownValues;
  selected?: ExportOption;
  locale: string;
  onLocaleChange: (locale: string) => void;
  unavailable: boolean;
  onSelect: (id: string) => void;
}

const ExportView = ({
  options,
  selected,
  unavailable,
  locale,
  onLocaleChange,
  onSelect,
}: ExportViewProps) => {
  const { get } = useFetchClient();
  const { toggleNotification } = useNotification();
  const getErrorMessage = useErrorMessage();
  const [table, setTable] = useState<TableData>();
  const [order, setOrder] = useState<string[]>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);
  const columns = table?.columns ?? [];
  const visible = order?.filter((name) => columns.includes(name)) ?? columns;
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  useEffect(() => {
    if (!selected) return;

    const controller = new AbortController();
    setError('');
    setLoading(true);
    const query = new URLSearchParams({
      id: selected.value,
      limit: String(perPage),
      offset: String((page - 1) * perPage),
      locale,
      timezone,
    });

    get<TableData>(`/csv-exporter/tabledata?${query}`, { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setTable(data);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) {
          setTable(undefined);
          setError(getErrorMessage(reason));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [get, selected, page, perPage, locale, timezone]);

  const download = async () => {
    if (!selected || !visible.length || downloading) return;
    setDownloading(true);
    try {
      const { data: blob } = await get('/csv-exporter/download', {
        responseType: 'blob',
        params: {
          id: encodeURIComponent(selected.value),
          locale: encodeURIComponent(locale),
          timezone: encodeURIComponent(timezone),
          sortOrder: visible.map(encodeURIComponent),
        },
      });

      const href = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = `${selected.fileName}-export-${format(new Date(), 'dd_MM_yyyy_HH_mm')}.csv`;
      link.click();
      window.URL.revokeObjectURL(href);
      toggleNotification({ type: 'success', message: `Download started for ${link.download}` });
    } catch {
      toggleNotification({
        type: 'danger',
        message: 'Could not download the CSV. Please try again.',
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Flex direction="column" alignItems="stretch" gap={5} paddingBottom={6}>
      <Flex
        alignItems="flex-end"
        wrap="wrap"
        gap={4}
        background="neutral0"
        shadow="filterShadow"
        padding={5}
        hasRadius
      >
        <Box flex="1 1 24rem" minWidth={0} maxWidth="32rem">
          <Field.Root>
            <Field.Label>Export</Field.Label>
            <SingleSelect
              value={selected?.value ?? ''}
              placeholder="Select an export"
              disabled={downloading}
              onChange={(value) => onSelect(String(value))}
            >
              {options.contentTypes.map(({ label, value }) => (
                <SingleSelectOption key={value} value={value}>
                  {label}
                </SingleSelectOption>
              ))}
            </SingleSelect>
          </Field.Root>
        </Box>
        {selected?.localized && options.locales.length > 0 && (
          <Box flex="1 1 18rem" minWidth={0} maxWidth={{ initial: '32rem', medium: '24rem' }}>
            <Field.Root>
              <Field.Label>Locale</Field.Label>
              <SingleSelect
                value={locale}
                disabled={downloading}
                onChange={(value) => {
                  if (value !== locale) {
                    setPage(1);
                    onLocaleChange(String(value));
                  }
                }}
              >
                {options.locales.map(({ label, value }) => (
                  <SingleSelectOption key={value} value={value}>
                    {label}
                  </SingleSelectOption>
                ))}
              </SingleSelect>
            </Field.Root>
          </Box>
        )}
        <Button
          marginLeft="auto"
          size="L"
          startIcon={<Download />}
          disabled={!visible.length || downloading || loading}
          loading={downloading}
          onClick={download}
        >
          {downloading ? 'Preparing CSV…' : 'Download CSV'}
        </Button>
      </Flex>
      {unavailable && (
        <Status variant="warning">
          <Typography>This export is unavailable. Choose a different export.</Typography>
        </Status>
      )}
      {error && (
        <Status variant="danger">
          <Typography>{error}</Typography>
        </Status>
      )}
      {selected && loading && !table && (
        <Flex justifyContent="center" padding={6}>
          <Loader>Loading preview</Loader>
        </Flex>
      )}
      {table && (
        <Preview
          table={table}
          loading={loading}
          visible={visible}
          onOrderChange={setOrder}
          currentPage={page}
          perPage={perPage}
          onPageChange={setPage}
          onPerPageChange={(value) => {
            setPage(1);
            setPerPage(value);
          }}
        />
      )}
    </Flex>
  );
};

export { HomePage };
