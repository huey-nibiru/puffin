import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import NoolySupportForm from "./nooly-support-form.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <NoolySupportForm />
  </StrictMode>,
);
