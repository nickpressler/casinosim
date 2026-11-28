import { handleApi } from "./_shared.js";

export const maxDuration = 60;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function handler(req: any, res: any): Promise<void> {
  const proto = first(req.headers?.["x-forwarded-proto"]) ?? "https";
  const host = first(req.headers?.["x-forwarded-host"]) ?? first(req.headers?.host) ?? "localhost";
  const url = `${proto}://${host}${req.url ?? "/"}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers ?? {})) {
    if (Array.isArray(value)) for (const item of value) headers.append(key, item);
    else if (value != null) headers.set(key, String(value));
  }

  let body: string | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    if (typeof req.body === "string") body = req.body;
    else if (Buffer.isBuffer(req.body)) body = req.body.toString("utf-8");
    else if (req.body && typeof req.body === "object") body = JSON.stringify(req.body);
  }

  let response: Response;
  try {
    response = await handleApi(new Request(url, { method: req.method, headers, body }));
  } catch (err) {
    console.error("api failure", err);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : "Unexpected server error." }));
    return;
  }

  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(Buffer.from(await response.arrayBuffer()));
}
