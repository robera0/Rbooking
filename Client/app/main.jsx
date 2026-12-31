import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/onest";
import { startInsights } from "../src/insights/start.js";
import App from "./App.jsx";
import { apiBase, bearerToken } from "./api.js";
import { startTelegram } from "./platform.js";
import "./styles/index.css";

// The same name as in the Telegram app: here it readies the phone.
startTelegram();
startInsights({ surface: "app", base: apiBase, token: bearerToken });
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
