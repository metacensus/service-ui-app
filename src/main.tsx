// library-ui fonts.css lacks the 600 that font-semibold renders at.
import "@fontsource/inter/600.css";
import "./app/globals.css";

import { ProtectionVerifierProvider } from "@metacensus/library-ui";
import { RouterProvider } from "@tanstack/react-router";
import React from "react";
import ReactDOM from "react-dom/client";

import { verifyRecord } from "@/features/protection";
import { router } from "./router";

const rootElement = document.getElementById("root")!;

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <ProtectionVerifierProvider verify={verifyRecord}>
      <RouterProvider router={router} />
    </ProtectionVerifierProvider>
  </React.StrictMode>
);
