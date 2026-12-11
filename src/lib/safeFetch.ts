// Some embedded previews proxy window.fetch through postMessage, which cannot clone
// Headers / Request / AbortSignal ("DataCloneError"). Hand fetch plain data instead.
const orig = window.fetch.bind(window);
const plainHeaders = (h: any) => {
  if (!h) return h;
  if (typeof Headers !== "undefined" && h instanceof Headers) { const o: Record<string, string> = {}; h.forEach((v, k) => (o[k] = v)); return o; }
  if (Array.isArray(h)) return Object.fromEntries(h);
  return h;
};
window.fetch = ((input: any, init: any = {}) => {
  let url = input, opts: any = { ...init };
  if (typeof Request !== "undefined" && input instanceof Request) {
    url = input.url;
    opts = { method: input.method, headers: input.headers, credentials: input.credentials, cache: input.cache, ...init };
  } else if (input instanceof URL) url = input.href;
  opts.headers = plainHeaders(opts.headers);
  return orig(url, opts).catch((e: any) => {
    if (e && e.name === "DataCloneError" && opts.signal) { const { signal, ...rest } = opts; return orig(url, rest); }
    throw e;
  });
}) as typeof window.fetch;
