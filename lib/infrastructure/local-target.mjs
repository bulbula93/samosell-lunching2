// No hosted project, preview deployment, fallback database, or remote TLS tunnel.
export function isLocalInfrastructureTarget(value) {
  try {
    const url = new URL(value ?? "")
    return ["postgres:", "postgresql:"].includes(url.protocol)
      && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
      && url.port === "54322" && url.pathname === "/postgres"
      && !url.search && !url.hash
  } catch { return false }
}
