import { defineConfig } from "vite";
import pyodideAssets from "crypto-lab-hidden-bit/vite-pyodide";
import pythonKit from "crypto-lab-hidden-bit/vite-python-kit";

export default defineConfig(() => ({
  base: "/crypto-lab-stego-suite/",
  plugins: [
    pyodideAssets(),
    pythonKit({ fileName: "stego-suite-python-kit.zip", prefix: "stego-suite-python-kit" })
  ],
  server: {
    host: true,
    port: 5173
  }
}));
