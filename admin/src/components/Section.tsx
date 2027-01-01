import type { ReactNode } from 'react';
import { Flex, Typography } from '@strapi/design-system';

interface SectionProps {
  title: ReactNode;
  action?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}

const Section = ({ title, description, action, children }: SectionProps) => (
  <Flex
    direction="column"
    alignItems="stretch"
    gap={4}
    minWidth={0}
    padding={{ initial: 4, medium: 5, large: 6 }}
    background="neutral0"
    shadow="filterShadow"
    hasRadius
  >
    <Flex direction="column" alignItems="stretch" gap={1}>
      <Flex gap={2} justifyContent="space-between" wrap="wrap" minHeight="3.2rem">
        <Typography variant="delta" tag="h2">
          {title}
        </Typography>
        {action}
      </Flex>
      {description && (
        <Typography variant="omega" textColor="neutral600">
          {description}
        </Typography>
      )}
    </Flex>
    {children}
  </Flex>
);

export { Section };
