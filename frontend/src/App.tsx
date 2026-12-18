import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import Index from "./pages/Index";
import NotFound from "./pages/NotFound";

const ApiConsole = lazy(() => import("./pages/ApiConsole"));
const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Index />} />
        {(import.meta.env.DEV || import.meta.env.VITE_ENABLE_API_MODE === "true") && (
          <Route path="/api-mode" element={<Suspense fallback={<p>Loading API console…</p>}><ApiConsole /></Suspense>} />
        )}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
    <Toaster theme="dark" position="bottom-right" />
  </QueryClientProvider>
);

export default App;
