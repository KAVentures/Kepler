/** The page a guest link opens. It shows one shared thread to a browser with no T3 session. */
export const GUEST_PAGE_PATH = "/guest";
/** The page a Kepler study invite opens, also in a browser with no session. */
export const STUDY_PAGE_PATH = "/study";

export const isGuestPath = (pathname: string) =>
  pathname === GUEST_PAGE_PATH || pathname === STUDY_PAGE_PATH;

export function isGuestPage(): boolean {
  return isGuestPath(window.location.pathname);
}
