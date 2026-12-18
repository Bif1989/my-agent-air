import type { NextConfig } from "next";

// Supplied at build time, including prebuilt releases. Omit for local development.
const releaseCommit = process.env.RELEASE_COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || "";
if (releaseCommit && !/^[0-9a-f]{40}$/.test(releaseCommit)) {
  throw new Error("Release commit must be a full 40-character Git SHA");
}

const securityHeaders = [
  ...(releaseCommit ? [{ key: "X-Release-Commit", value: releaseCommit }] : []),
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  { key: "Content-Security-Policy", value: "object-src 'none'; frame-ancestors 'self' https://vk.com https://*.vk.com https://vk.ru https://*.vk.ru; base-uri 'self'; form-action 'self'" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const privateRoutes = [
  "admin", "admin-agent-detail", "agent-detail", "agents", "api", "assistant",
  "billing", "dashboard", "director", "deal-detail", "deals", "feed", "feed-post",
  "feed-post-edit", "forgot-password", "login", "messages", "messenger",
  "messenger-room", "messenger-room-settings", "offers", "profile", "referral",
  "register", "request-detail", "request-edit", "requests", "reset-password",
  "reviews", "rfq-control", "s", "supplier-invite", "supplier-request", "support",
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      ...privateRoutes.map((route) => ({
        source: `/${route}/:path*`,
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      })),
    ];
  },
  async redirects() {
    return [
      {
        source: "/messages/:dealId",
        destination: "/deals/:dealId#chat",
        permanent: false,
      },
      {
        source: "/s/:token",
        destination: "/supplier-request/:token",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/admin/agents/:id",
        destination: "/admin-agent-detail",
      },
      {
        source: "/agents/:id",
        destination: "/agent-detail",
      },
      {
        source: "/deals/:id",
        destination: "/deal-detail",
      },
      {
        source: "/feed/:postId/edit",
        destination: "/feed-post-edit",
      },
      {
        source: "/feed/:postId",
        destination: "/feed-post",
      },
      {
        source: "/messenger/:roomId/settings",
        destination: "/messenger-room-settings",
      },
      {
        source: "/messenger/:roomId",
        destination: "/messenger-room",
      },
      {
        source: "/requests/:id/edit",
        destination: "/request-edit",
      },
      {
        source: "/requests/:id",
        destination: "/request-detail",
      },
      {
        source: "/supplier-request/:token",
        destination: "/supplier-invite",
      },
    ];
  },
};

export default nextConfig;
