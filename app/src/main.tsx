import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import App from "./App";
import { SessionProvider } from "./lib/session";
import { InspectorProvider } from "./components/Inspector";
import { Toaster } from "./components/Layout";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter basename="/factory">
      <SessionProvider>
        <InspectorProvider>
          <App />
          <Toaster />
        </InspectorProvider>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);
