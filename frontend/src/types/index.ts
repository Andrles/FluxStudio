export type Page =
  "generate" | "edit" | "gallery" | "models" | "settings" | "diagnostics";
export interface Params {
  prompt: string;
  model: "6bit" | "8bit";
  width: number;
  height: number;
  steps: number;
  seed: number | null;
  low_memory: boolean;
  upsampler: "4bit" | "8bit" | null;
  inputs: string[];
}
export interface Job {
  id: string;
  created: string;
  updated: string;
  status: string;
  favorite: boolean;
  payload: Params & { operation: string };
  detail: {
    error?: string;
    step?: number;
    total?: number;
    started?: number;
    output?: string;
    prompt?: string;
    width?: number;
    height?: number;
    duration_s?: number;
    peak_memory_gb?: number;
    export_error?: string;
  };
}
export interface Model {
  id: string;
  name: string;
  quantization: string;
  repo: string;
  bytes: number;
  expected_gb: number | null;
  path: string;
  ready: boolean;
  status: string;
  incomplete: boolean;
  missing: string[];
  memory: string;
  recommended: boolean;
  active: boolean;
}
export interface Settings {
  language: "ru";
  theme: "system" | "dark" | "light";
  output_folder: string;
  export_format: "png" | "jpeg" | "webp";
  width: number;
  height: number;
  steps: number;
  seed: number | null;
  low_memory: boolean;
}
export interface InputImage {
  id: string;
  url: string;
  width: number;
  height: number;
}
export interface Template {
  id?: string;
  name: string;
  prompt: string;
}
export interface SystemReport {
  version: string;
  macos: string;
  architecture: string;
  cpu: string;
  model_state: string;
  worker_active: boolean;
  ram_bytes: number;
  memory_used_bytes: number | null;
  disk_free_bytes: number;
  python: string;
  python_path: string;
  packages: Record<string, string | null>;
  metal: boolean | null;
  data_path: string;
  server: string;
  last_generation: Job["detail"] | null;
  errors: { id: string; error: string }[];
}
declare global {
  interface Window {
    webkit?: {
      messageHandlers: {
        studio: { postMessage: (data: Record<string, unknown>) => void };
      };
    };
  }
}
