function isLocalPostgresUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1"
    );
  } catch {
    return false;
  }
}

function normalizeCaCert(raw) {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  const unescaped = trimmed.replace(/\\n/g, "\n");
  if (unescaped.includes("-----BEGIN CERTIFICATE-----")) {
    return unescaped;
  }
  const decoded = Buffer.from(trimmed, "base64").toString("utf8");
  if (decoded.includes("-----BEGIN CERTIFICATE-----")) {
    return decoded;
  }
  const body = trimmed.replace(/\s+/g, "").match(/.{1,64}/g)?.join("\n");
  if (!body) return undefined;
  return `-----BEGIN CERTIFICATE-----\n${body}\n-----END CERTIFICATE-----\n`;
}

/**
 * Returns verified TLS config for every non-local Postgres URL.
 */
export function resolveScriptDbSsl(connectionString) {
  if (isLocalPostgresUrl(connectionString)) return undefined;
  const ca = normalizeCaCert(process.env.DATABASE_CA_CERT);
  return {
    rejectUnauthorized: true,
    ...(ca ? { ca } : {}),
  };
}
