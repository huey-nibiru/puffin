import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import PuffinSupportForm from "./nooly-support-form.jsx";

createRoot(document.getElementById("root")).render(
	<StrictMode>
		<PuffinSupportForm />
	</StrictMode>,
);
