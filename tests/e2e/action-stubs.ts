import { readFileSync } from "node:fs";

/**
 * The server actions a module exports, for stubbing them in the isolated
 * page harness: read from the source, so a new action needs no list here.
 */
export function actionNames(specifier: string): string[] {
  const source = readFileSync(
    `src/${specifier.replace(/^@\//, "")}.ts`,
    "utf8",
  );
  return [...source.matchAll(/^export async function (\w+)/gm)].map(
    (match) => match[1],
  );
}
