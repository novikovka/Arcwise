export async function functionError(error: unknown): Promise<Error> {
  if (
    error &&
    typeof error === "object" &&
    "context" in error &&
    error.context instanceof Response
  ) {
    try {
      const body = await error.context.clone().json();
      if (typeof body.error === "string") return new Error(body.error);
    } catch {
      /* Keep the transport message when the response was not JSON. */
    }
  }
  return error instanceof Error
    ? error
    : new Error("Серверная функция недоступна. Повторите запрос.");
}
