import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5000/api/v1",
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  timeout: 15000,
});

export function getApiError(error) {
  if (error.response) {
    const response = error.response.data;

    return {
      status: error.response.status,
      message: response?.message || "Something went wrong.",
      errors: response?.errors || [],
    };
  }

  if (error.request) {
    return {
      status: null,
      message: "Unable to connect to the server. Please try again.",
      errors: [],
    };
  }

  return {
    status: null,
    message: error.message || "An unexpected error occurred.",
    errors: [],
  };
}

export default api;
