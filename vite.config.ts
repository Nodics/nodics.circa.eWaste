import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from "vite";
import storefrontPort from "./storefront-port.generated.json";

/** Read the development certificate and key for the local HTTPS server. */
export function loadBrowserTls(env: Record<string, string>) {
  const keyPath = env.NODICS_HTTPS_KEY_FILE?.trim();
  const certificatePath = env.NODICS_HTTPS_CERT_FILE?.trim();
  if (Boolean(keyPath) !== Boolean(certificatePath)) {
    throw new Error("Supply both Nodics HTTPS launch paths");
  }
  return keyPath && certificatePath
    ? { key: readFileSync(keyPath), cert: readFileSync(certificatePath) }
    : undefined;
}

/** Preserves the explicit tunnel and loopback host admission when Vite terminates TLS. */
function secureHostAdmission(allowedHosts: string[]): Plugin {
  const configure = (server: Pick<ViteDevServer, "middlewares">) => {
    server.middlewares.use((request, response, next) => {
      const host = request.headers.host;
      try {
        if (host && !/[\s/\\@?#]/.test(host)) {
          const { hostname } = new URL("https://" + host);
          if (["localhost", "127.0.0.1", "[::1]"].includes(hostname) ||
              allowedHosts.some(expected => hostname === expected ||
                (expected.startsWith(".") && (hostname === expected.slice(1) || hostname.endsWith(expected))))) {
            return next();
          }
        }
      } catch {
        // Reject malformed host headers before Vite or a proxy uses them.
      }
      response.statusCode = 403;
      response.end("Forbidden");
    });
  };
  return {
    name: "circa-https-host-admission",
    configureServer: configure,
    configurePreviewServer: configure,
  };
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const https = command === "serve" ? loadBrowserTls(env) : undefined;
  const port = Number(env[storefrontPort.name] || storefrontPort.fallback);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(storefrontPort.name + " must be an integer between 1 and 65535");
  const profileTarget = env.VITE_CIRCA_PROFILE_TARGET ?? "http://127.0.0.1:4300";
  const wcmsOnlineTarget = env.VITE_CIRCA_WCMS_ONLINE_TARGET ?? "http://127.0.0.1:4314";
  const telegramInput = storefrontPort.telegramOrigin;
  const telegramOrigin = env[telegramInput.name] || telegramInput.fallback;
  let telegramUrl: URL;
  try {
    telegramUrl = new URL(telegramOrigin);
  } catch {
    throw new Error(telegramInput.name + " must be an exact HTTP(S) origin");
  }
  if (/[\u0000-\u0020\u007f]/.test(telegramOrigin) || !["http:", "https:"].includes(telegramUrl.protocol) ||
      telegramUrl.hostname.startsWith(".") || telegramUrl.hostname.includes("*") ||
      ["0.0.0.0", "[::]"].includes(telegramUrl.hostname) || telegramUrl.username || telegramUrl.password ||
      telegramUrl.pathname !== "/" || telegramUrl.search || telegramUrl.hash) {
    throw new Error(telegramInput.name + " must be an exact HTTP(S) origin");
  }
  const allowedHosts = [".trycloudflare.com", telegramUrl.hostname];
  return {
    plugins: [react(), ...(https ? [secureHostAdmission(allowedHosts)] : [])],
    server: {
      port,
      strictPort: true,
      https,
      allowedHosts,
      proxy: {
        "^/nodics/(cart|checkoutCore|digitalCore|bidding|order)(/|$)": {
          target: env.VITE_CIRCA_COMMERCE_TARGET ?? "http://127.0.0.1:4350",
          changeOrigin: true,
        },
        "/nodics/loyaltyApi": {
          target: env.VITE_CIRCA_LOYALTY_TARGET ?? "http://127.0.0.1:4350",
          changeOrigin: true,
        },
        "/nodics/engagement": {
          target: env.VITE_CIRCA_ENGAGEMENT_TARGET ?? "http://127.0.0.1:4330",
          changeOrigin: true,
        },
        "/nodics/commsApi": {
          target:
            env.VITE_CIRCA_COMMUNICATION_TARGET ?? "http://127.0.0.1:4330",
          changeOrigin: true,
        },
        "/nodics/locationMap": {
          target: env.VITE_CIRCA_LOCATION_TARGET ?? "http://127.0.0.1:4370",
          changeOrigin: true,
        },
        "/nodics/profile": {
          target: profileTarget,
          changeOrigin: true,
        },
        "/nodics/backoffice": {
          target: profileTarget,
          changeOrigin: true,
        },
        "/nodics/cms": {
          target: wcmsOnlineTarget,
          changeOrigin: true,
        },
        "/nodics/media/v0/content": {
          target: wcmsOnlineTarget,
          changeOrigin: true,
        },
        "/nodics/media": {
          target: env.VITE_CIRCA_MEDIA_TARGET ?? "http://127.0.0.1:4312",
          changeOrigin: true,
        },
        "/nodics": {
          target:
            env.VITE_CIRCA_BACKEND_PROXY_TARGET ?? "http://127.0.0.1:4370",
          changeOrigin: true,
        },
      },
    },
    build: { outDir: "dist", emptyOutDir: true },
    test: {
      environment: "jsdom",
      globals: true,
      setupFiles: "./test/setup.ts",
    },
  };
});
