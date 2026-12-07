import { config } from "zod/v4/core";

// Zod compiles object parsers with `new Function` when it can, and finds out
// by trying once. The production Content Security Policy has no
// 'unsafe-eval', so that probe was refused and reported as a violation on
// every page. Parsing without the compiled fast path is the same validation.
config({ jitless: true });
