import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import { startTelegram } from "./tg.js";
import { bearerToken } from "./api.js";
import { startInsights } from "../src/insights/start.js";
import "./styles.css";

startTelegram();
startInsights({ surface: "telegram", base: String(import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, ""), token: bearerToken });
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
