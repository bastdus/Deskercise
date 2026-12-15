import { z } from 'zod';

// Extension pages run under a strict CSP without 'unsafe-eval'. Zod's JIT would try
// `new Function()` (and log a CSP error), so every schema module imports `z` from here.
z.config({ jitless: true });

export { z };
