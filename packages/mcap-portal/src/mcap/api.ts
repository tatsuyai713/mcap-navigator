import type { TreeNode } from "./types";

export async function fetchTree(): Promise<TreeNode> {
  const res = await fetch("/api/tree");
  if (!res.ok) {
    throw new Error("Failed to load MCAP tree");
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
  return url.toString();
}
