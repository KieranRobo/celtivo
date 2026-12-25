// The settings that point the app at the fake Claude and a throwaway database. They're set on the
// process, which Next puts ahead of .env.local, and an empty value counts as set. So whatever a
// developer has in .env.local, their key and the real services are out of reach.

/** Never a variable: the fake listens on this machine and the app is only ever sent here. */
export const FAKE_HOST = "127.0.0.1";
/** Not a key. The fake refuses any other, and the real API would refuse this one. */
export const FAKE_API_KEY = "fake-key-for-local-use";
export const FAKE_INBOUND_SECRET = "fake-inbound-secret";
export const DEFAULT_FAKE_PORT = 4010;

/**
 * On the Postgres from `pnpm db:up`, but not the database `pnpm dev` uses: there, a later run with a
 * real key would pick up emails and trips left by the fake and pay to read them.
 */
export const DEFAULT_DATABASE_URL = "postgres://celtivo:celtivo@localhost:5432/celtivo_fake";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export function fakeEnv({ fakePort, databaseUrl }: { fakePort: number; databaseUrl: string }) {
  return {
    ANTHROPIC_BASE_URL: `http://${FAKE_HOST}:${fakePort}`,
    ANTHROPIC_API_KEY: FAKE_API_KEY,
    // Other ways the SDK can be given credentials.
    ANTHROPIC_AUTH_TOKEN: "",
    ANTHROPIC_CUSTOM_HEADERS: "",
    DATABASE_URL: databaseUrl,
    INBOUND_EMAIL_SECRET: FAKE_INBOUND_SECRET,
    // Without these, raw emails are read from .inbound/.
    R2_ENDPOINT: "",
    R2_ACCESS_KEY_ID: "",
    R2_SECRET_ACCESS_KEY: "",
    EXTRACTION_JOB: "on",
  };
}

/** Throws unless these settings can only reach the fake and a local throwaway database. */
export function assertFakeEnv(env: Record<string, string | undefined>) {
  const api = parse(env.ANTHROPIC_BASE_URL);
  if (api?.protocol !== "http:" || !LOCAL_HOSTS.includes(api.hostname)) {
    throw new Error(
      "ANTHROPIC_BASE_URL isn't on this machine, so the app could reach real Claude.",
    );
  }
  if (env.ANTHROPIC_API_KEY !== FAKE_API_KEY || env.ANTHROPIC_AUTH_TOKEN) {
    throw new Error("ANTHROPIC_API_KEY isn't the fake's dummy key.");
  }
  assertFakeDatabase(env.DATABASE_URL);
}

/** The name matters too: localhost could be a tunnel to a hosted database. */
export function assertFakeDatabase(databaseUrl: string | undefined) {
  const url = parse(databaseUrl);
  if (!url || !/^postgres(ql)?:$/.test(url.protocol) || !LOCAL_HOSTS.includes(url.hostname)) {
    throw new Error("The database isn't on this machine, so it won't be filled with sample trips.");
  }
  // pg takes a "host" option there over the one checked above.
  if (url.search) throw new Error("The database URL can't have options after a “?”.");
  if (!/^\/[a-z0-9_]+_fake$/.test(url.pathname)) {
    throw new Error("The database's name must end in _fake, to keep it apart from real data.");
  }
}

const parse = (url = "") => (URL.canParse(url) ? new URL(url) : null);

/** A port from the environment, or the default. */
export function portFrom(value: string | undefined, fallback: number): number {
  const port = Number(value || fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`"${value}" isn't a port number.`);
  }
  return port;
}
