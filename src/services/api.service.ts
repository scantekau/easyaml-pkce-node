import axios from 'axios';

const apiClient = axios.create();

// All easyAML API calls go through our server proxy
export function easyamlApi() {
  return {
    get: (path: string) => apiClient.get(`/api/easyaml${path}`),
    post: (path: string, data?: unknown) => apiClient.post(`/api/easyaml${path}`, data),
    put: (path: string, data?: unknown) => apiClient.put(`/api/easyaml${path}`, data),
    delete: (path: string) => apiClient.delete(`/api/easyaml${path}`),
  };
}
