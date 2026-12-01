// Client bundler settings (build spec 11). `vite build` writes client/dist, which the server serves in
// production. The dev server proxies Socket.IO to the backend, so both run on one origin.
// A plain object is enough here, so the file does not import Vite (the module rules check imports).
export default {
  server: {
    proxy: {
      "/socket.io": { target: process.env.BACKEND_URL ?? "http://localhost:3000", ws: true },
    },
  },
};
