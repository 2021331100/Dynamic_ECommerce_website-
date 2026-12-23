import axios from "axios";

// Set VITE_API_URL at build time, for example https://api.example.com/api/v1.
// Without it, production expects the API on the same domain.
export const axiosInstance = axios.create({
  baseURL:
    import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV ? "http://localhost:4000/api/v1" : "/api/v1"),
  withCredentials: true,
  timeout: 30000,
});

// Callers read error.response.data.message. Network errors and non-JSON replies have none,
// so fill it in here instead of letting every caller crash.
axiosInstance.interceptors.response.use(undefined, (error) => {
  if (!error.response?.data?.message) {
    const message = error.response
      ? "Something went wrong. Please try again."
      : "Cannot reach the server. Check your connection and try again.";
    error.response = { ...error.response, data: { message } };
  }
  return Promise.reject(error);
});
