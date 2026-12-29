import { config } from "zod";

// Zod probes for `eval` to speed up parsing. The CSP forbids it, and the refused
// probe shows up as an error in the console, so tell Zod not to try.
config({ jitless: true });

export { z } from "zod";
