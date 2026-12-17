// jsdom has no CSS.escape (every real browser does). Minimal stand-in that
// covers the identifiers the tests use; not a full CSSOM implementation.
if (typeof globalThis.CSS === 'undefined' || typeof globalThis.CSS.escape !== 'function') {
  (globalThis as unknown as { CSS: { escape: (v: string) => string } }).CSS = {
    escape: (v: string) => v.replace(/[^a-zA-Z0-9_\u00A0-\uFFFF-]/g, (c) => `\\${c}`),
  };
}
