// Next's bundled path-to-regexp (the matcher of next.config `headers`
// sources) ships without types; tests use it to check header paths.
declare module "next/dist/compiled/path-to-regexp" {
  export function pathToRegexp(
    path: string,
    keys?: unknown[],
    options?: Record<string, unknown>,
  ): RegExp;
}
