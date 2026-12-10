const endpoint = "https://script.google.com/macros/s/AKfycbx1Q6FVrXhLL7PAGb5EpQIonuL8jigUzVyYI1B_pg03b77gA4UWHGs7eNSjtdBw6nzb4g/exec";

export async function submitRestock(fields, { signal } = {}) {
  const body = new URLSearchParams({ ...fields, format: "json" });
  // Keep Google browser sessions out of requests to the public service.
  const response = await fetch(endpoint, { method: "POST", credentials: "omit", cache: "no-store", body, signal });
  if (!response.ok) throw new Error("Stock alert service unavailable");
  return response.json();
}
