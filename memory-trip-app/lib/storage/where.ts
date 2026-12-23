/** Is this address (of a database, for example) one on this computer? */
export function isOnThisComputer(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { hostname, searchParams } = new URL(url);
  // "?host=" in a database address wins over the host in front of it.
  return ["localhost", "127.0.0.1", "[::1]"].includes(hostname) && !searchParams.has("host");
}
