export type TreeNode = {
  name: string;
  path: string;
  type: "folder" | "file";
  recording?: string;
  children?: TreeNode[];
};
