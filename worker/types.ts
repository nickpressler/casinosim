export type Env = {
  DB: { query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }> };
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  LUNEMO_ISSUER?: string;
  LUNEMO_CLIENT_ID?: string;
};
