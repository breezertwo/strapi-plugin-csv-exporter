import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Field, Flex, Modal, Textarea, TextInput, Typography } from '@strapi/design-system';
import { styled } from 'styled-components';

import type { ModelDescriptions } from '../../../../shared/settings';
import { fallbacks, setFallback } from '../../../../shared/template';
import { validateTemplate, type TemplateColumn } from './draft';
import { FieldPicker } from './FieldPicker';

interface TemplateDialogProps {
  uid: string;
  models: ModelDescriptions['models'];
  ignore: string[];
  initial?: TemplateColumn;
  taken: string[];
  onSave: (column: TemplateColumn) => void;
  onClose: () => void;
}

const Fallback = styled(Field.Root)`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
  gap: ${({ theme }) => theme.spaces[2]};
  overflow-wrap: anywhere;
`;

const TemplateDialog = ({
  uid,
  models,
  ignore,
  initial,
  taken,
  onSave,
  onClose,
}: TemplateDialogProps) => {
  const [name, setName] = useState(initial?.name ?? '');
  const [template, setTemplate] = useState(initial?.template ?? '');
  const [submitted, setSubmitted] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const cursor = useRef<number>();
  const errors = validateTemplate({ name, template }, taken);
  const fields = fallbacks(template);

  const insert = (path: string) => {
    const start = input.current?.selectionStart ?? template.length;
    const end = input.current?.selectionEnd ?? start;
    const placeholder = `{${path}}`;
    cursor.current = start + placeholder.length;
    setTemplate(template.slice(0, start) + placeholder + template.slice(end));
  };

  useLayoutEffect(() => {
    if (cursor.current !== undefined) {
      input.current?.focus();
      input.current?.setSelectionRange(cursor.current, cursor.current);
      cursor.current = undefined;
    }
  });

  return (
    <Modal.Root open onOpenChange={(open) => !open && onClose()}>
      <Modal.Content
        aria-describedby=""
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          nameInput.current?.focus();
        }}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <Modal.Header>
          <Modal.Title>{initial ? 'Edit template column' : 'Add template column'}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Flex gap={6} alignItems="flex-start" wrap="wrap">
            <Flex flex="1 1 30rem" minWidth={0} direction="column" alignItems="stretch" gap={4}>
              <Field.Root error={submitted ? errors.name : undefined} required>
                <Field.Label>Column name</Field.Label>
                <TextInput
                  ref={nameInput}
                  value={name}
                  placeholder="Summary"
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                    setName(event.target.value)
                  }
                />
                <Field.Error />
              </Field.Root>
              <Field.Root
                error={submitted ? errors.template : undefined}
                hint="Mix text and fields. Fields don't need their own column."
                required
              >
                <Field.Label>Template</Field.Label>
                <Textarea
                  ref={input}
                  rows={4}
                  value={template}
                  placeholder={'{title} by {author.name ?? "Unknown"}'}
                  onChange={(event) => setTemplate(event.target.value)}
                />
                <Field.Error />
                <Field.Hint />
              </Field.Root>
              {fields.length > 0 && (
                <Flex
                  role="group"
                  aria-label="Text for empty fields"
                  direction="column"
                  alignItems="stretch"
                  gap={2}
                >
                  <Typography variant="pi" fontWeight="bold">
                    Text for empty fields
                  </Typography>
                  {fields.map(({ path, fallback }, index) => (
                    <Fallback key={index}>
                      <Field.Label fontWeight="regular" textColor="neutral600">
                        {path}
                      </Field.Label>
                      <TextInput
                        size="S"
                        value={fallback}
                        onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                          setTemplate(setFallback(template, index, event.target.value))
                        }
                      />
                    </Fallback>
                  ))}
                </Flex>
              )}
            </Flex>
            <Flex flex="1 1 30rem" minWidth={0} direction="column" alignItems="stretch" gap={3}>
              <Typography tag="h3" variant="delta">
                Insert field at cursor
              </Typography>
              <FieldPicker uid={uid} models={models} ignore={ignore} onInsert={insert} />
            </Flex>
          </Flex>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="tertiary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              setSubmitted(true);
              if (!errors.name && !errors.template) onSave({ name: name.trim(), template });
            }}
          >
            {initial ? 'Apply changes' : 'Add column'}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
};

export { TemplateDialog };
