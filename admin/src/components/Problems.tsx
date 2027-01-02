import { Typography } from '@strapi/design-system';

const Problems = ({ messages }: { messages: string[] }) => (
  <>
    {messages.map((message) => (
      <Typography key={message} variant="pi" textColor="danger600" style={{ whiteSpace: 'normal' }}>
        {message}
      </Typography>
    ))}
  </>
);

export { Problems };
