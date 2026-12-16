import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Navigate, RouterProvider, createBrowserRouter } from "react-router";
import { createVantage } from "@vantage-ui/client";
import { VantageProvider } from "@vantage-ui/client/react";
import { schema, type Schema } from "./vantage.gen";
import { ConnectionGate } from "./ConnectionGate";
import { getToken } from "./db";
import { AppShell } from "./components/AppShell";
import { ContentManagerLayout } from "./pages/ContentManagerLayout";
import { ListView } from "./pages/ListView";
import { CreateView, EditView } from "./pages/EditView";
import { ContentManagerHome } from "./pages/ContentManagerHome";
import { TranslationsPage } from "./pages/Translations";
import { SideBySide } from "./pages/SideBySide";
import { Gallery } from "./pages/Gallery";
// Built from src/tailwind.css by the Tailwind CLI (see README note in tailwind.css).
import "./tailwind.gen.css";

const db = createVantage<Schema>({ schema, token: getToken });

// A data router: the edit view's unsaved-change guard needs react-router's blocker.
const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { path: "/", element: <Navigate to="/content-manager" replace /> },
      {
        path: "/content-manager",
        element: <ContentManagerLayout />,
        children: [
          { index: true, element: <ContentManagerHome /> },
          { path: "collection-types/:type", element: <ListView /> },
          { path: "collection-types/:type/create", element: <CreateView /> },
          { path: "collection-types/:type/:documentId", element: <EditView /> },
          { path: "single-types/:type", element: <EditView /> },
          // Translations (chunk 07): the worklist and the side-by-side screen.
          { path: "translations", element: <TranslationsPage /> },
          { path: "collection-types/:type/:documentId/translate", element: <SideBySide /> },
          { path: "single-types/:type/translate", element: <SideBySide /> },
        ],
      },
      // The edit view's components with sample data, every state (no server rows).
      { path: "/gallery", element: <Gallery /> },
      { path: "*", element: <Navigate to="/content-manager" replace /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <VantageProvider db={db} fallback={<ConnectionGate />}>
      <ConnectionGate>
        <RouterProvider router={router} />
      </ConnectionGate>
    </VantageProvider>
  </StrictMode>,
);
