/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS entry point loaded directly by Passenger / node */
/* Gharo Properties: cPanel (Phusion Passenger) startup file for the prebuilt standalone package.
 *
 *   Application root:          the folder this file is in (e.g. gharo-app)
 *   Application startup file:  server.js
 *
 * Everything the site needs is already inside ./app (prebuilt Next.js standalone server and its production
 * dependencies, including the Linux x64 image library). Do NOT run "NPM Install" or any build on the server.
 * Configuration comes from the environment variables set in cPanel → Setup Node.js App.
 */
"use strict";

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20 || (major === 20 && minor < 9)) {
  console.error(`Gharo Properties needs Node.js 20.9 or newer (this server runs ${process.version}). Select Node.js 20 or 22 in Setup Node.js App.`);
  process.exit(1);
}

// After a Server Action redirect (e.g. admin sign-in), Next fetches the next page from its own origin and forwards
// the request's cookies. Under Passenger the app has no reachable TCP port, so Next would fall back to
// http://<host>:3000, which on a shared server may belong to another account. Point it at a closed loopback port
// instead; Next then uses a normal browser redirect (one harmless "failed to get redirect response" log line).
const passenger = typeof globalThis.PhusionPassenger !== "undefined";
if (passenger && !process.env.__NEXT_PRIVATE_ORIGIN) process.env.__NEXT_PRIVATE_ORIGIN = "http://127.0.0.1:9";

if (!process.env.UPLOAD_DIR) {
  console.warn("! UPLOAD_DIR is not set: uploads would be stored inside the app folder and lost when the package is replaced. Set UPLOAD_DIR=/home/<user>/gharo-uploads.");
}

// Next's standalone server binds to $HOSTNAME. Shells and containers often set HOSTNAME to the machine name, which
// would bind only that interface (and not 127.0.0.1). Listen on all interfaces unless LISTEN_HOST says otherwise.
// (Under Passenger the listen address is managed by Passenger itself.)
process.env.HOSTNAME = process.env.LISTEN_HOST || "0.0.0.0";

require("./app/server.js");
