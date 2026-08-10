import ldap from "ldapjs";

const server = ldap.createServer();

const SUFFIX = "dc=corp,dc=local";

const mockUsers: Record<string, string> = {
  admin: "Mohamed123!",
  mohamed: "1452",
  johndoe: "Password123!",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
server.bind(SUFFIX, (req: any, res: any, next: any) => {
  const dn = req.dn.toString();

  console.log(`[Fake LDAP] Bind attempt: ${dn}`);
  console.log(
    `[Fake LDAP] Credentials received: ${req.credentials ? "YES" : "NO"}`,
  );

  // Expected:
  // uid=mohamed,dc=corp,dc=local
  const match = dn.match(/^uid=([^,]+),/i);

  if (!match) {
    console.log(`[Fake LDAP] Invalid DN: ${dn}`);
    return next(new ldap.InvalidCredentialsError());
  }

  const username = match[1];

  console.log(`[Fake LDAP] Username: ${username}`);

  const expectedPassword = mockUsers[username];

  if (expectedPassword === undefined) {
    console.log(`[Fake LDAP] Unknown user: ${username}`);
    return next(new ldap.InvalidCredentialsError());
  }

  if (expectedPassword !== req.credentials) {
    console.log(`[Fake LDAP] Wrong password for: ${username}`);
    return next(new ldap.InvalidCredentialsError());
  }

  console.log(`[Fake LDAP] Auth SUCCESS: ${username}`);

  res.end();
  return next();
});

server.on("error", (err) => {
  console.error("[Fake LDAP] Server error:", err);
});

const PORT = 1389;

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[Fake LDAP] Listening on ldap://127.0.0.1:${PORT}`);
  console.log(`[Fake LDAP] Example DN: uid=mohamed,${SUFFIX}`);
});
