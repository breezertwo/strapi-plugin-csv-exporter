import { useAPIErrorHandler } from '@strapi/strapi/admin';

export const useErrorMessage = () => {
  const { formatAPIError } = useAPIErrorHandler();

  return (error: unknown): string => {
    try {
      return formatAPIError(error as Parameters<typeof formatAPIError>[0]);
    } catch {
      return 'The server could not be reached. Try again.';
    }
  };
};
