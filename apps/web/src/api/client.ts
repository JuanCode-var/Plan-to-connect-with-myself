import { getAuthToken } from "../lib/authToken";

// `/api` (default) asume mismo origen — así funciona hoy con el nginx de
// docker-compose, que hace de proxy de `/api` hacia el contenedor `api`. En
// un despliegue con el front y la API en dominios distintos (AWS Amplify +
// Render, por ejemplo), se define VITE_API_URL en el entorno de build con la
// URL completa de la API (incluyendo el "/api" final).
const API_BASE = import.meta.env.VITE_API_URL ?? "/api";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (!res.ok) {
    const body = await res.json().catch(() => undefined);
    throw new ApiError(
      body?.error ? JSON.stringify(body.error) : res.statusText,
      res.status,
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}
