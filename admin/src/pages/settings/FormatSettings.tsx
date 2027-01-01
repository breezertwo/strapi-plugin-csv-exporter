import { Blocker, Form, useFetchClient, useNotification } from '@strapi/strapi/admin';
import { Button, Field, Flex, Grid, TextInput, Toggle } from '@strapi/design-system';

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
  { name: 'dateOnlyFormat', label: 'Date' },
  { name: 'timeFormat', label: 'Time' },
  { name: 'timeZone', label: 'Time zone' },
];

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
      toggleNotification({ type: 'success', message: 'Formats saved' });
    } catch (error) {
      toggleNotification({ type: 'danger', message: getErrorMessage(error) });
    }
  };

  return (
    <Form method="PUT" initialValues={initialValues} onSubmit={handleSubmit}>
      {({ values, onChange: setValue, modified, isSubmitting }) => (
        <Section
          title="Formats"
          description="Used by every export. Empty fields use the value shown."
        >
          <Blocker />
          <Grid.Root gap={4}>
            {TEXT_OPTIONS.map(({ name, label }) => (
              <Grid.Item key={name} col={6} s={12} direction="column" alignItems="stretch">
                <Field.Root name={name}>
                  <Field.Label>{label}</Field.Label>
                  <TextInput
                    value={values[name]}
                    placeholder={defaults[name] ?? 'Time zone of the browser'}
                    onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                      setValue(name, event.target.value)
                    }
                  />
                </Field.Root>
              </Grid.Item>
            ))}
            <Grid.Item col={6} s={12} direction="column" alignItems="stretch">
              <Field.Root name="bom" hint="Lets Excel read special characters">
                <Field.Label>UTF-8 byte order mark</Field.Label>
                <Toggle
                  onLabel="On"
                  offLabel="Off"
                  checked={values.bom}
                  onChange={(event) => setValue('bom', event.target.checked)}
                />
                <Field.Hint />
              </Field.Root>
            </Grid.Item>
          </Grid.Root>
          <Flex justifyContent="flex-end">
            <Button type="submit" size="S" disabled={!modified} loading={isSubmitting}>
              Save formats
            </Button>
          </Flex>
        </Section>
      )}
    </Form>
  );
};

export { FormatSettings };
