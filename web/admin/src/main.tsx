import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { createVantage } from "@vantage-ui/client";
import { VantageProvider } from "@vantage-ui/client/react";
import { schema, type Schema } from "./vantage.gen";
import { ConnectionGate } from "./ConnectionGate";
import { getToken } from "./db";
import { AppShell } from "./components/AppShell";
import { ContentManagerLayout } from "./pages/ContentManagerLayout";
import { ListView } from "./pages/ListView";
import { SingleTypeView } from "./pages/SingleTypeView";
import { ContentManagerHome } from "./pages/ContentManagerHome";
// Built from src/tailwind.css by the Tailwind CLI (see README note in tailwind.css).
import "./tailwind.gen.css";

const db = createVantage<Schema>({ schema, token: getToken });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <VantageProvider db={db} fallback={<ConnectionGate />}>
      <ConnectionGate>
        <BrowserRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<Navigate to="/content-manager" replace />} />
              <Route path="/content-manager" element={<ContentManagerLayout />}>
                <Route index element={<ContentManagerHome />} />
                <Route path="collection-types/:type" element={<ListView />} />
                <Route path="single-types/:type" element={<SingleTypeView />} />
              </Route>
              <Route path="*" element={<Navigate to="/content-manager" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ConnectionGate>
    </VantageProvider>
  </StrictMode>,
);
