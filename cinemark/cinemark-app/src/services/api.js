import axios from 'axios';

const baseURL = (import.meta.env.VITE_API_URL || 'https://cinemark-beta.vercel.app').replace(/\/+$/, '');

const api = axios.create({
  baseURL
});

export default api;
