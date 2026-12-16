// `SESSION_HINT` of the auth middleware, repeated so no server code reaches the browser entry.
const HINT = "tenon-session";

/** Whether the session hint cookie is set. It only says that asking for the admin bar is worth a request. */
export const hasSessionHint = (cookie = document.cookie) =>
  new RegExp(`(^|;\\s*)${HINT}=[^;]`).test(cookie);

/** Removes the session hint, e.g. after the session expired. */
export const clearSessionHint = () => {
  document.cookie = `${HINT}=; max-age=0; path=/`;
};
