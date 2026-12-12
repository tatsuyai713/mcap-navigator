import type { TreeNode } from "./types";

export const source = new URLSearchParams(window.location.search).get("storage") ?? "";

export async function fetchTree(): Promise<TreeNode> {
  const res = await fetch("/api/tree?source=" + encodeURIComponent(source));
  if (!res.ok) {
    const body = await res.json().catch(() => undefined);
    throw new Error(body?.error ?? "Failed to load MCAP tree");
  }
  return res.json();
}

function encodePath(relPath: string) {
  return relPath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function buildFileUrl(relPath: string) {
  const encodedPath = encodePath(relPath);
  const url = new URL(`/api/file/${encodedPath}`, window.location.origin);
  if (source) url.searchParams.set("source", source);
  return url.toString();
}
