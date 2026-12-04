import "./index.css";
import "./design/landing.css";
import "./design/auth.css";
import "./design/workspace.css";
import "./design/admin.css";
import "./design/admin-professional.css";
import "./design/preview.css";
import "./design/redesign-light.css";
import "./design/redesign.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
