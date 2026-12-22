export const APP_CONFIG = {
  name: "FeedPilot",
  tagline: "Optimize Your Product Data. Improve Your Store Health. Get Shopping-Ready.",
  apiVersion: "2026-10",
  requiredScopes: ["read_products", "write_products", "read_legal_policies", "read_shipping"],
  palette: {
    primary: "#1B2A4A",
    secondary: "#64748B",
    background: "#F7F8FA",
    surface: "#FFFFFF",
    success: "#16A36A",
    warning: "#E9A23B",
    error: "#DC5252",
    border: "#E7EAF0",
  },
} as const;
