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
import { Home } from "./pages/Home";
import { ReviewQueue } from "./pages/ReviewQueue";
import { HistoryPage } from "./pages/HistoryPage";
import { PersonProvider } from "./person";
import { ReleasesPage } from "./pages/ReleasesPage";
import { ReleaseDetail } from "./pages/ReleaseDetail";
import { PreviewPage } from "./pages/PreviewPage";
import { MediaLibrary } from "./pages/MediaLibrary";
// Built from src/tailwind.css by the Tailwind CLI (see README note in tailwind.css).
import "./tailwind.gen.css";

const db = createVantage<Schema>({ schema, token: getToken });

// A data router: the edit view's unsaved-change guard needs react-router's blocker.
const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      // Home (chunk 09): the landing page after sign-in, with the Content Manager's menu beside it.
      { path: "/", element: <ContentManagerLayout />, children: [{ index: true, element: <Home /> }] },
      {
        path: "/content-manager",
        element: <ContentManagerLayout />,
        children: [
          { index: true, element: <ContentManagerHome /> },
          // To publish (chunk 09): the review queue.
          { path: "review", element: <ReviewQueue /> },
          { path: "collection-types/:type", element: <ListView /> },
          { path: "collection-types/:type/create", element: <CreateView /> },
          { path: "collection-types/:type/:documentId", element: <EditView /> },
          { path: "single-types/:type", element: <EditView /> },
          // Translations (chunk 07): the worklist and the side-by-side screen.
          { path: "translations", element: <TranslationsPage /> },
          { path: "collection-types/:type/:documentId/translate", element: <SideBySide /> },
          { path: "single-types/:type/translate", element: <SideBySide /> },
          // Content history (chunk 13): an entry × locale's versions, preview and restore.
          { path: "collection-types/:type/:documentId/history", element: <HistoryPage /> },
          { path: "single-types/:type/history", element: <HistoryPage /> },
        ],
      },
      // Preview (chunk 11): the entry on the site beside its form, over the whole window.
      { path: "/content-manager/collection-types/:type/:documentId/preview", element: <PreviewPage /> },
      { path: "/content-manager/single-types/:type/preview", element: <PreviewPage /> },
      // Releases (chunk 14): the Planned / Done list and one release, Strapi's routes.
      { path: "/plugins/content-releases", element: <ReleasesPage /> },
      { path: "/plugins/content-releases/:releaseId", element: <ReleaseDetail /> },
      // The Media Library (chunk 08): folders, files, uploads, the details panel.
      { path: "/media", element: <MediaLibrary /> },
      // The edit view's components with sample data, every state (no server rows).
      { path: "/gallery", element: <Gallery /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <VantageProvider db={db} fallback={<ConnectionGate />}>
      <ConnectionGate>
        <PersonProvider>
          <RouterProvider router={router} />
        </PersonProvider>
      </ConnectionGate>
    </VantageProvider>
  </StrictMode>,
);
