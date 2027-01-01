import type { ReactNode } from 'react';
import { Flex, Typography } from '@strapi/design-system';

interface SectionProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}

const Section = ({ title, description, children }: SectionProps) => (
  <Flex
    direction="column"
    alignItems="stretch"
    gap={4}
    padding={6}
    background="neutral0"
    shadow="filterShadow"
    hasRadius
  >
    <Flex direction="column" alignItems="stretch" gap={1}>
      <Typography variant="delta" tag="h2">
        {title}
      </Typography>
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
