import axios from "axios";

// Set VITE_API_ORIGIN at build time (e.g. https://nova-class-backend.onrender.com) when deploying.
const API_ORIGIN = import.meta.env.VITE_API_ORIGIN || "http://localhost:5001";
const API = axios.create({ baseURL: `${API_ORIGIN}/api` });
export { API_ORIGIN };

// Links and images load files without the Authorization header, so these URLs carry the token instead.
function withToken(url, storage) {
  return `${url}?token=${encodeURIComponent(storage.getItem("nova_token") || "")}`;
}

// Accepts a stored file name or the "/uploads/<name>" form the API returns.
export function uploadUrl(file, { storage = localStorage } = {}) {
  const name = String(file).split("/").pop();
  return withToken(`${API_ORIGIN}/uploads/${encodeURIComponent(name)}`, storage);
}

export function materialFileUrl(materialId, { storage = localStorage } = {}) {
  return withToken(`${API_ORIGIN}/api/classroom/materials/${materialId}/file`, storage);
}

// Auto-attach token
API.interceptors.request.use((config) => {
  const token = localStorage.getItem("nova_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// A token the server no longer accepts (they last 7 days) makes every request fail with 401, which the pages show as
// "could not be loaded" or "is the server running?". Send the student to the login page instead. Wrong-password answers
// from the login / sign-up endpoints are 401 as well and must not do this.
export function handleExpiredSession(error, { storage = localStorage, goToLogin = () => window.location.assign("/login") } = {}) {
  const status = error?.response?.status;
  const url = String(error?.config?.url || "");
  if (status === 401 && storage.getItem("nova_token") && !url.includes("/auth/")) {
    ["nova_token", "nova_name", "nova_role", "nova_email"].forEach(key => storage.removeItem(key));
    goToLogin();
  }
  return Promise.reject(error);
}
API.interceptors.response.use(response => response, handleExpiredSession);

export default API;
