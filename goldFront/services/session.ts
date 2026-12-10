/** Route handler that clears the session cookie and sends the user to the login page. */
export const SESSION_EXPIRED_PATH = "/api/session/expired";

/**
 * Should this API failure end the session? True for an invalid/expired token
 * (401) and for a deactivated account (403 ACCOUNT_DEACTIVATED). The login call
 * itself is excluded: a wrong password there is just a form error.
 */
export function shouldEndSession(
  status: number,
  code: string | undefined,
  endpoint: string,
): boolean {
  if (endpoint.startsWith("/api/auth/login")) return false;
  return status === 401 || (status === 403 && code === "ACCOUNT_DEACTIVATED");
}
