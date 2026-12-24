/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS entry point loaded directly by Passenger / node */
/**
 * Production entry point for cPanel "Setup Node.js App" (Phusion Passenger) or any plain Node host.
 *   Application startup file: server.js        (run `npm run build` first)
 * Passenger provides the listening socket/port automatically; elsewhere PORT (default 3000) is used.
 * Environment variables come from the cPanel app's "Environment variables" panel or a .env file
 * next to this file (never commit it).
 */
const { createServer } = require("node:http");
const next = require("next");

const port = Number.parseInt(process.env.PORT || "3000", 10);
// Next's custom server assumes http://localhost:3000 for its internal fetch after a Server Action redirect
// (e.g. admin sign-in), forwarding the request's cookies. On shared hosting that address may belong to another
// account's app, so never leave it at the default:
//  - Passenger (cPanel): the app has no reachable TCP port → point the fetch at a closed loopback port; Next then
//    falls back to a normal client-side redirect.
//  - plain Node: tell Next the real port so the fetch reaches this server.
const passenger = typeof globalThis.PhusionPassenger !== "undefined"; // global defined by Passenger's Node loader
if (passenger && !process.env.__NEXT_PRIVATE_ORIGIN) process.env.__NEXT_PRIVATE_ORIGIN = "http://127.0.0.1:9";
const app = next(passenger || !Number.isFinite(port) ? { dev: false, dir: __dirname } : { dev: false, dir: __dirname, hostname: "127.0.0.1", port });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    createServer((req, res) => handle(req, res)).listen(port, () => {
      console.log(`> Gharo Properties ready on port ${port} (${process.env.NODE_ENV || "production"})`);
    });
  })
  .catch((err) => {
    console.error("Failed to start:", err);
    process.exit(1);
  });
