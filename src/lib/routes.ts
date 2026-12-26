// Paths the app serves itself. Every API call goes through the generated Client,
// on `/metacensus/api/v1/*` relative to the SPA's own origin.

export const routes = {
  // Pages the router gates on.
  app: {
    dashboard: "/dashboard",
    account: "/account",
    device: "/device",
    approveDevice: "/device/approve",
  },
};
