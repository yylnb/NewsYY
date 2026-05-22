export function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    const cause = error.cause;
    if (cause instanceof Error) {
      return `${error.message}: ${cause.message}`;
    }

    return error.message;
  }

  return String(error);
}

