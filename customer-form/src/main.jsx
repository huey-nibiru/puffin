import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import puffinSupportForm from "./puffin-support-form.jsx";

createRoot(document.getElementById("root")).render(
	<StrictMode>
		<puffinSupportForm />
	</StrictMode>,
);
