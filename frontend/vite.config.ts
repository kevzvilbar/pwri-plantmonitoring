import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { VitePWA } from "vite-plugin-pwa";
import path from "path";
import fs from "node:fs";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import { cspHashes } from "./vite-plugins/cspHashes";

const require = createRequire(import.meta.url);
const pkg = require("./package.json") as { version?: string };

function resolveAppBuildMeta(baseVersion = "1.0.0") {
  let commitCount = "";
  let shortSha = "";
  try {
    commitCount = execSync("git rev-list --count HEAD", {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
  } catch {
    commitCount = process.env.GITHUB_RUN_NUMBER ?? "";
  }

  try {
    const rawSha =
      process.env.VERCEL_GIT_COMMIT_SHA ||
      process.env.GITHUB_SHA ||
      execSync("git rev-parse --short=7 HEAD", {
        stdio: ["ignore", "pipe", "ignore"],
      })
        .toString()
        .trim();
    shortSha = rawSha.slice(0, 7);
  } catch {
    shortSha = "";
  }

  const [major = "1", minor = "0"] = baseVersion.split(".");
  const versionCore = commitCount ? `${major}.${minor}.${commitCount}` : baseVersion;
  const appVersion = shortSha ? `${versionCore} (${shortSha})` : versionCore;

  // Format build timestamp in Asia/Manila (UTC+8) so multiple deploys on the same day are distinguishable
  const phtIso = new Date(Date.now() + 8 * 3600_000).toISOString();
  const buildDate = `${phtIso.slice(0, 10)} ${phtIso.slice(11, 16)} PHT`;

  return { appVersion, buildDate, versionCore, shortSha };
}

const buildMeta = resolveAppBuildMeta(pkg.version ?? "1.0.0");

export default defineConfig(({ mode }) => ({
  base: (process.env.VERCEL || process.env.E2E_ROOT_BASE) ? '/' : '/pwri-plantmonitoring/',
  envPrefix: ["VITE_"],
  define: {
    __APP_VERSION__: JSON.stringify(buildMeta.appVersion),
    __APP_BUILD_DATE__: JSON.stringify(buildMeta.buildDate),
  },
  server: {
    host: "0.0.0.0",
    port: 5000,
    allowedHosts: true,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    cspHashes(),
    {
      name: "emit-version-json",
      buildStart() {
        const payload = JSON.stringify(
          {
            version: buildMeta.appVersion,
            versionCore: buildMeta.versionCore,
            buildDate: buildMeta.buildDate,
            commit: buildMeta.shortSha,
            timestamp: Date.now(),
          },
          null,
          2,
        );
        try {
          fs.writeFileSync(path.resolve(__dirname, "public/version.json"), payload, "utf-8");
        } catch {
          /* ignore write errors in read-only environments */
        }
      },
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: JSON.stringify(
            {
              version: buildMeta.appVersion,
              versionCore: buildMeta.versionCore,
              buildDate: buildMeta.buildDate,
              commit: buildMeta.shortSha,
              timestamp: Date.now(),
            },
            null,
            2,
          ),
        });
      },
      closeBundle() {
        const payload = JSON.stringify(
          {
            version: buildMeta.appVersion,
            versionCore: buildMeta.versionCore,
            buildDate: buildMeta.buildDate,
            commit: buildMeta.shortSha,
            timestamp: Date.now(),
          },
          null,
          2,
        );
        try {
          fs.writeFileSync(path.resolve(__dirname, "dist/version.json"), payload, "utf-8");
        } catch {
          /* ignore write errors in read-only environments */
        }
      },
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && (req.url === "/version.json" || req.url.startsWith("/version.json?"))) {
            res.setHeader("Content-Type", "application/json");
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
            res.end(
              JSON.stringify({
                version: buildMeta.appVersion,
                versionCore: buildMeta.versionCore,
                buildDate: buildMeta.buildDate,
                commit: buildMeta.shortSha,
                timestamp: Date.now(),
              }),
            );
            return;
          }
          next();
        });
      },
    },
    VitePWA({
      // "prompt": a new service worker waits until src/main.tsx activates it via
      // lib/pwaUpdate.ts — automatically once the tab has been idle ≥10 min with
      // nothing mid-save, or when the operator taps "Update now". (With
      // "autoUpdate" and no registration call, tabs kept the old bundle until
      // closed — field devices ran pre-fix code for hours after a deploy.)
      registerType: "prompt",
      includeAssets: ["favicon.ico", "robots.txt"],
      manifest: {
        name: "PWRI Plant Monitoring",
        short_name: "PWRI Monitor",
        description: "Production, water quality, and compliance monitoring for water treatment plants.",
        // Relative rather than absolute so both deploy targets work without
        // a build-time branch here too — Vercel serves from "/", GitHub
        // Pages from "/pwri-plantmonitoring/" (see `base` above) — "." keeps
        // both the start URL and the installed scope relative to wherever
        // the manifest itself was served from.
        start_url: ".",
        scope: ".",
        display: "standalone",
        background_color: "#0b1e2e",
        theme_color: "#0b1e2e",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
      workbox: {
        // Precache the built app shell (JS/CSS/HTML/icons) only. No
        // runtimeCaching entries are added for the Supabase API — reads and
        // writes stay network-only and fail exactly as they do today when
        // offline (DataState's existing error/retry UI handles that). This
        // makes the *shell* installable and loadable with zero connectivity;
        // it deliberately does not paper over stale or unavailable data.
        globPatterns: ["**/*.{js,css,html,svg,png,ico,webmanifest}"],
        navigateFallback: "index.html",
        importScripts: ["sw-push.js"],
      },
    }),
    ...(mode === 'production'
      ? (() => {
          try {
            const { sentryVitePlugin } = require('@sentry/vite-plugin');
            return [
              sentryVitePlugin({
                org: process.env.SENTRY_ORG,
                project: process.env.SENTRY_PROJECT,
                authToken: process.env.SENTRY_AUTH_TOKEN,
                sourcemaps: {
                  assets: './dist/**',
                },
              }),
            ];
          } catch {
            return [];
          }
        })()
      : []),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        // 2026-08-17: split vendor code out of the shared "index" chunk.
        // Measured before/after on this exact codebase (npm run build):
        //   before: one 733.9 kB / 218.2 kB gz chunk, welding
        //           react/react-dom/react-router, @supabase/*, @radix-ui/*,
        //           and date-fns to app code that changes on every commit.
        //   after:  220.8 kB / 65.2 kB gz app chunk +
        //           vendor-react (187.9 kB / 62.1 kB gz) +
        //           vendor-supabase (196.5 kB / 51.7 kB gz) +
        //           vendor-radix (120.5 kB / 36.6 kB gz) +
        //           vendor-date-fns (28.7 kB / 8.3 kB gz)
        // Total gzip bytes are roughly flat (this isn't a size reduction --
        // it's the same code, split into more pieces, which loses a little
        // cross-chunk gzip redundancy). The actual win is cache lifetime:
        // these four vendor groups rarely change between commits, but were
        // previously re-downloaded by every returning user on every deploy
        // because they lived inside the one chunk that changes whenever any
        // app code does. Split out, ~530 kB raw of vendor code now survives
        // across deploys in the browser cache; only the ~220 kB app chunk
        // needs re-fetching after a typical commit.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          // Match on the actual npm package name (the path segment right after
          // node_modules/), not a loose substring of the whole id — the
          // original id.includes("react-dom") check also matched
          // "@floating-ui/react-dom" (a dependency @radix-ui/react-popper
          // pulls in for Popover/Tooltip/Select/DropdownMenu positioning).
          const pkg = id.match(/\/node_modules\/(@[^/]+\/[^/]+|[^/]+)\//)?.[1];
          if (!pkg) return;
          if (pkg === "@supabase" || pkg.startsWith("@supabase/")) return "vendor-supabase";
          if (pkg === "date-fns") return "vendor-date-fns";
          if (
            pkg === "recharts" ||
            pkg?.startsWith("d3-") ||
            pkg === "victory-vendor"
          ) {
            return "vendor-charts";
          }
          // React and Radix are one bucket, not two. Radix is built entirely
          // on top of React (every @radix-ui/react-* package imports
          // React.forwardRef/createContext/etc. at module top level) and
          // pulls in @floating-ui for positioning, so a "vendor-react" and a
          // "vendor-radix" chunk can never truly be independent — Rollup
          // also has to place shared CJS-interop runtime helpers in
          // whichever chunk it emits first. Splitting them produced a real
          // circular import (vendor-react.js <-> vendor-radix.js, each
          // statically importing the other), which crashed on load with
          // "Cannot read properties of undefined (reading 'forwardRef')"
          // because vendor-radix's top-level code ran before vendor-react
          // had finished initializing. Verified fixed by evaluating the
          // built module graph directly in Node (same ESM linking/
          // evaluation semantics as a browser) before and after this change.
          if (
            pkg === "react" ||
            pkg === "react-dom" ||
            pkg === "scheduler" ||
            pkg === "react-router" ||
            pkg === "react-router-dom" ||
            pkg.startsWith("@remix-run/") ||
            pkg.startsWith("@radix-ui/") ||
            pkg.startsWith("@floating-ui/")
          ) {
            return "vendor-react";
          }
        },
      },
    },
  },
}));
