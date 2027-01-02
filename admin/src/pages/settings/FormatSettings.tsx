import { TZDate } from '@date-fns/tz';
import {
  BackButton,
  Blocker,
  Form,
  Layouts,
  Page,
  useFetchClient,
  useNotification,
} from '@strapi/strapi/admin';
import {
  Box,
  Button,
  Checkbox,
  Field,
  Flex,
  Grid,
  MenuItem,
  SimpleMenu,
  TextButton,
  TextInput,
  Typography,
} from '@strapi/design-system';
import { ArrowsCounterClockwise, Check } from '@strapi/icons';
import { format } from 'date-fns';

import type { FormatOptions, SettingsDescription } from '../../../../shared/settings';
import { Section } from '../../components/Section';
import { useErrorMessage } from '../../utils/useErrorMessage';

interface FormatSettingsProps {
  settings: SettingsDescription;
  onChange: () => Promise<void>;
}

type TextOption = Exclude<keyof FormatOptions, 'bom'>;

const TEXT_OPTIONS: { name: TextOption; label: string }[] = [
  { name: 'dateFormat', label: 'Date and time' },
  { name: 'timeZone', label: 'Time zone' },
  { name: 'dateOnlyFormat', label: 'Date only' },
  { name: 'timeFormat', label: 'Time only' },
];

const PRESETS = [
  { date: 'dd.MM.yyyy', time: 'HH:mm' },
  { date: 'dd/MM/yyyy', time: 'HH:mm' },
  { date: 'MM/dd/yyyy', time: 'h:mm a' },
  { date: 'yyyy-MM-dd', time: 'HH:mm:ss' },
];

const SAMPLE_DATE = new Date(2026, 8, 24, 15, 30);

const example = (name: TextOption, pattern: string, timeZone?: string) => {
  let date = SAMPLE_DATE;
  if (name === 'timeZone' || name === 'dateFormat') {
    try {
      date = timeZone
        ? new TZDate('2026-09-24T15:30:00Z', timeZone)
        : new Date('2026-09-24T15:30:00Z');
      format(date, 'HH:mm');
    } catch {
      return name === 'timeZone' ? { error: 'Use a time zone like Europe/Berlin or +02:00.' } : {};
    }
    if (name === 'timeZone') {
      return { hint: 'Applies to timestamps. Use a name like Europe/Berlin or a UTC offset.' };
    }
  }
  try {
    const sample = format(date, pattern);
    return {
      hint: (
        <>
          Appears as{' '}
          <Typography variant="pi" fontWeight="semiBold" textColor="neutral800">
            {sample}
          </Typography>
        </>
      ),
    };
  } catch {
    return { error: 'Check the format or choose a preset.' };
  }
};

const FormatSettings = ({ settings: { options, defaults }, onChange }: FormatSettingsProps) => {
  const { put } = useFetchClient();
  const { toggleNotification } = useNotification();
  const getErrorMessage = useErrorMessage();

  const initialValues = {
    ...Object.fromEntries(TEXT_OPTIONS.map(({ name }) => [name, options[name] ?? ''])),
    bom: options.bom ?? defaults.bom ?? true,
  } as Required<FormatOptions>;

  const handleSubmit = async ({ bom, ...texts }: Required<FormatOptions>) => {
    try {
      await put('/csv-exporter/settings/options', {
        ...Object.fromEntries(Object.entries(texts).filter(([, value]) => value.trim())),
        ...(bom !== (defaults.bom ?? true) && { bom }),
      });
      await onChange();
      toggleNotification({ type: 'success', message: 'File settings saved' });
    } catch (error) {
      toggleNotification({ type: 'danger', message: getErrorMessage(error) });
    }
  };

  return (
    <Page.Main>
      <Page.Title>File settings</Page.Title>
      <Form method="PUT" initialValues={initialValues} onSubmit={handleSubmit}>
        {({ values, onChange: setValue, modified, isSubmitting }) => {
          const effective = (name: TextOption) =>
            values[name].trim() ? values[name] : (defaults[name] ?? '');
          const fields = TEXT_OPTIONS.map(({ name, label }) => ({
            name,
            label,
            ...example(name, effective(name), effective('timeZone')),
          }));

          return (
            <>
              <Blocker />
              <Layouts.Header
                title="File settings"
                subtitle="These settings apply to every CSV export."
                navigationAction={
                  <Box display={{ initial: 'none', medium: 'block' }}>
                    <BackButton fallback="/settings/csv-exporter" />
                  </Box>
                }
                primaryAction={
                  <Button
                    type="submit"
                    size="S"
                    startIcon={<Check />}
                    disabled={!modified || fields.some(({ error }) => error)}
                    loading={isSubmitting}
                  >
                    Save settings
                  </Button>
                }
              />
              <Layouts.Content>
                <Flex direction="column" alignItems="stretch" gap={5}>
                  <Section
                    title="Date and time formats"
                    description="Choose a preset or enter your own formats. Leave a field blank to use the default shown."
                    action={
                      <SimpleMenu
                        label="Choose preset"
                        size="S"
                        variant="secondary"
                        popoverPlacement="bottom-end"
                      >
                        {PRESETS.map(({ date, time }) => (
                          <MenuItem
                            key={date}
                            onSelect={() => {
                              setValue('dateFormat', `${date} ${time}`);
                              setValue('dateOnlyFormat', date);
                              setValue('timeFormat', time);
                            }}
                          >
                            {format(SAMPLE_DATE, `${date} ${time}`)}
                          </MenuItem>
                        ))}
                      </SimpleMenu>
                    }
                  >
                    <Grid.Root gap={5}>
                      {fields.map(({ name, label, hint, error }) => (
                        <Grid.Item
                          key={name}
                          col={6}
                          s={12}
                          direction="column"
                          alignItems="stretch"
                        >
                          <Field.Root name={name} hint={hint} error={error}>
                            <Field.Label>{label}</Field.Label>
                            <TextInput
                              value={values[name]}
                              placeholder={defaults[name] ?? 'Browser time zone'}
                              onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                                setValue(name, event.target.value)
                              }
                            />
                            <Field.Hint />
                            <Field.Error />
                          </Field.Root>
                        </Grid.Item>
                      ))}
                    </Grid.Root>
                    <Typography variant="pi" textColor="neutral600">
                      Use dd for day, MM for month, yyyy for year and HH:mm for hours and minutes.
                    </Typography>
                  </Section>
                  <Section title="Spreadsheet compatibility">
                    <Flex direction="column" alignItems="flex-start" gap={2}>
                      <Checkbox
                        checked={values.bom}
                        onCheckedChange={(checked) => setValue('bom', checked === true)}
                      >
                        Include a UTF-8 byte order mark (BOM)
                      </Checkbox>
                      <Typography variant="pi" textColor="neutral600">
                        This helps Excel display accents and other special characters correctly.
                      </Typography>
                    </Flex>
                  </Section>
                  <Flex>
                    <TextButton
                      startIcon={<ArrowsCounterClockwise />}
                      disabled={
                        !TEXT_OPTIONS.some(({ name }) => values[name]) &&
                        values.bom === (defaults.bom ?? true)
                      }
                      onClick={() => {
                        TEXT_OPTIONS.forEach(({ name }) => setValue(name, ''));
                        setValue('bom', defaults.bom ?? true);
                      }}
                    >
                      Restore defaults
                    </TextButton>
                  </Flex>
                </Flex>
              </Layouts.Content>
            </>
          );
        }}
      </Form>
    </Page.Main>
  );
};

export { FormatSettings };
