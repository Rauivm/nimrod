import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

const mount = document.getElementById("root");
if (!mount) throw new Error("Elemento #root nao encontrado em index.html");

createRoot(mount).render(
  <StrictMode>
    <App />
  </StrictMode>
);
