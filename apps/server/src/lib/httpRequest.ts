export type HttpRequest = {
  get(name: string): string | undefined;
  headers: Record<string, string | string[] | undefined>;
  hostname: string;
  protocol: string;
  query: Record<string, unknown>;
  socket: { remoteAddress?: string };
  aborted?: boolean;
};
