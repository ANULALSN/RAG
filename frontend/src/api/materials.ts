import { API_BASE_URL } from "./config";

// Isolated constant for the multipart form field name, since it's currently unconfirmed by the backend contract.
export const MATERIAL_UPLOAD_FIELD_NAME = "file";

export interface Material {
  id: string;
  status?: string;
  display_name?: string;
  filename?: string;
  created_at?: string;
  // Handle response defensively by allowing other properties
  [key: string]: unknown;
}

async function getErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const error: unknown = await response.json();
    if (typeof error === "object" && error !== null && "detail" in error && typeof error.detail === "string") {
      return error.detail;
    }
  } catch {
    // Keep the fallback message.
  }
  return fallback;
}

export async function uploadMaterial(subjectSlug: string, file: File): Promise<Material> {
  const formData = new FormData();
  formData.append(MATERIAL_UPLOAD_FIELD_NAME, file);

  const response = await fetch(`${API_BASE_URL}/subjects/${encodeURIComponent(subjectSlug)}/materials`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to upload material."));
  }

  return response.json();
}

export async function getMaterials(subjectSlug: string): Promise<Material[]> {
  const response = await fetch(`${API_BASE_URL}/subjects/${encodeURIComponent(subjectSlug)}/materials`);
  
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to fetch materials."));
  }
  
  return response.json();
}

export async function getMaterial(materialId: string): Promise<Material> {
  const response = await fetch(`${API_BASE_URL}/materials/${encodeURIComponent(materialId)}`);
  
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to fetch material details."));
  }
  
  return response.json();
}

export async function deleteMaterial(materialId: string): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/materials/${encodeURIComponent(materialId)}`, {
    method: "DELETE",
  });
  
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, "Failed to delete material."));
  }
}
