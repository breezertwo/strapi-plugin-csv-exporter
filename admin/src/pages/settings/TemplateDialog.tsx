import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Field, Flex, Modal, Textarea, TextInput, Typography } from '@strapi/design-system';

import type { ModelDescriptions } from '../../../../shared/settings';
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
  const [fallback, setFallback] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const cursor = useRef<number>();
  const errors = validateTemplate({ name, template }, taken);
  const invalidFallback = fallback.includes('"');

  const insert = (path: string) => {
    if (invalidFallback) return;
    const start = input.current?.selectionStart ?? template.length;
    const end = input.current?.selectionEnd ?? start;
    const placeholder = fallback ? `{${path} ?? "${fallback}"}` : `{${path}}`;
    cursor.current = start + placeholder.length;
    setTemplate(template.slice(0, start) + placeholder + template.slice(end));
    setFallback('');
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
                hint="Combine text with fields. You can use a field here without adding it as a separate column."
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
              <Field.Root
                hint="Set this before inserting a field to show this text when its value is empty."
                error={invalidFallback ? 'Use text without double quotes.' : undefined}
              >
                <Field.Label>Fallback for the next field</Field.Label>
                <TextInput
                  value={fallback}
                  placeholder="Optional"
                  onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
                    setFallback(event.target.value)
                  }
                />
                <Field.Error />
                <Field.Hint />
              </Field.Root>
            </Flex>
            <Flex flex="1 1 30rem" minWidth={0} direction="column" alignItems="stretch" gap={3}>
              <Typography tag="h3" variant="delta">
                Insert a field
              </Typography>
              <Typography textColor="neutral600">
                Choose a field to insert it at the cursor.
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
