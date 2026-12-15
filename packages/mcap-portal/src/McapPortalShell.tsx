import { useEffect, useMemo, useRef, useState } from "react";
import { makeStyles } from "tss-react/mui";

import { AddPanelMenu } from "@lichtblick/suite-base/components/AppBar/AddPanelMenu";
import { BuiltinIcon } from "@lichtblick/suite-base/components/BuiltinIcon";
import { usePlayerSelection } from "@lichtblick/suite-base/context/PlayerSelectionContext";
import { useWorkspaceActions } from "@lichtblick/suite-base/context/Workspace/useWorkspaceActions";

import { useWorkspaceStore } from "@lichtblick/suite-base/context/Workspace/WorkspaceContext";

import { buildFileUrl, fetchTree, source } from "./mcap/api";
import { FileTree } from "./mcap/FileTree";
import type { TreeNode } from "./mcap/types";

const useStyles = makeStyles()((theme) => ({
  root: {
    display: "grid",
    gridTemplateColumns: "240px minmax(0, 1fr)",
    height: "100vh",
    background: theme.palette.background.default,
    color: theme.palette.text.primary,
  },
  sidebar: {
    background: theme.palette.background.paper,
    color: theme.palette.text.primary,
    display: "flex",
    flexDirection: "column",
    gap: 12,
    padding: "12px 10px 14px",
    borderRight: `1px solid ${theme.palette.divider}`,
  },
  sidebarHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  brand: {
    fontSize: 14,
    fontWeight: 600,
  },
  subBrand: {
    fontSize: 10,
    color: theme.palette.text.secondary,
    marginTop: 4,
  },
  ghostButton: {
    border: `1px solid ${theme.palette.divider}`,
    background: theme.palette.background.default,
    color: "inherit",
    padding: "4px 8px",
    borderRadius: 999,
    cursor: "pointer",
    fontSize: 11,
  },
  treePanel: {
    flex: 1,
    overflow: "auto",
    paddingRight: 4,
  },
  sectionTitle: {
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: "0.12em",
    color: theme.palette.text.secondary,
  },
  selectionPanel: {
    background: theme.palette.background.default,
    padding: 10,
    borderRadius: 10,
    border: `1px solid ${theme.palette.divider}`,
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  toolsPanel: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  toolsRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: 6,
  },
  toolButton: {
    width: 32,
    height: 32,
    borderRadius: 10,
    border: `1px solid ${theme.palette.divider}`,
    background: theme.palette.background.paper,
    color: "inherit",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    "&[aria-pressed=true]": {
      background: theme.palette.action.selected,
      borderColor: theme.palette.primary.main,
    },
    transition: "all 0.2s ease",
    "&:hover": {
      borderColor: theme.palette.action.active,
      background: theme.palette.action.hover,
    },
  },
  toolIcon: {
    display: "inline-flex",
    "& svg": {
      width: 18,
      height: 18,
    },
  },
  selectionList: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: 6,
    fontSize: 12,
    fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },
  errorBanner: {
    fontSize: 11,
    color: theme.palette.error.main,
    background: theme.palette.background.paper,
    border: `1px solid ${theme.palette.error.main}`,
    borderRadius: 8,
    padding: "6px 8px",
  },
  selectionItem: {
    background: theme.palette.background.paper,
    borderRadius: 8,
    padding: "6px 8px",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  hint: {
    fontSize: 12,
    color: theme.palette.text.secondary,
  },
  empty: {
    fontSize: 12,
    color: theme.palette.text.secondary,
    padding: "8px 4px",
  },
  viewer: {
    display: "flex",
    flexDirection: "column",
    minHeight: 0,
  },
  viewerHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: "16px 20px 12px",
    borderBottom: `1px solid ${theme.palette.divider}`,
  },
  viewerTitle: {
    fontSize: 16,
    fontWeight: 600,
  },
  viewerSubtitle: {
    fontSize: 12,
    color: theme.palette.text.secondary,
    marginTop: 4,
  },
  workspace: {
    flex: 1,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  workspaceBody: {
    flex: 1,
    minHeight: 0,
    display: "flex",
    flexDirection: "column",
  },
  mobileStack: {
    [theme.breakpoints.down("md")]: {
      gridTemplateColumns: "1fr",
      gridTemplateRows: "auto 1fr",
    },
  },
}));

type Props = {
  children: React.JSX.Element;
};

export function McapPortalShell({ children }: Props) {
  const { classes, cx } = useStyles();
  const { selectSource } = usePlayerSelection();
  const { dialogActions, sidebarActions } = useWorkspaceActions();
  const [tree, setTree] = useState<TreeNode | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // The player already opens deep links. Keep the tree and selection panel in sync.
  const initial = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    const paths = new Set<string>();
    const folders = new Set([""]);
    if (params.get("ds") === "remote-file") {
      for (const value of (params.get("ds.url") ?? "").split(",")) {
        try {
          const url = new URL(value);
          if (url.origin !== location.origin || !url.pathname.startsWith("/api/file/")) continue;
          const path = decodeURIComponent(url.pathname.slice("/api/file/".length));
          if (buildFileUrl(path) !== url.href) continue;
          paths.add(path);
          const parts = path.split("/");
          for (let i = 1; i < parts.length; ++i) folders.add(parts.slice(0, i).join("/"));
        } catch {
          // Invalid and external URLs are handled by the player itself.
        }
      }
    }
    return { paths, folders };
  }, []);
  const [expanded, setExpanded] = useState<Set<string>>(initial.folders);
  const [selected, setSelected] = useState<Set<string>>(initial.paths);
  const [addPanelAnchorEl, setAddPanelAnchorEl] = useState<HTMLElement | null>(null);
  const lastSelectionRef = useRef(Array.from(initial.paths).sort().map(buildFileUrl).join(","));

  const selectedPaths = useMemo(() => Array.from(selected).sort(), [selected]);
  const addPanelOpen = Boolean(addPanelAnchorEl);
  const [hasLocal, setHasLocal] = useState(true);
  const [sources, setSources] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const left = useWorkspaceStore((state) => state.sidebars.left);
  const right = useWorkspaceStore((state) => state.sidebars.right);
  useEffect(() => {
    void fetch("/api/config")
      .then((response) => response.json())
      .then((config) => {
        setHasLocal(Boolean(config.rootDir));
        setSources(config.sources ?? []);
      })
      .catch(() => setLoadError("Cannot load storage configuration."));
  }, []);

  const loadTree = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const nextTree = await fetchTree();
      setTree(nextTree);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Load failed");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTree();
  }, []);

  useEffect(() => {
    if (!selectedPaths.length) {
      lastSelectionRef.current = "";
      return;
    }
    const urls = selectedPaths.map((path) => buildFileUrl(path));
    const urlParam = urls.join(",");
    if (lastSelectionRef.current === urlParam) {
      return;
    }
    lastSelectionRef.current = urlParam;
    selectSource("remote-file", {
      type: "connection",
      params: {
        url: urlParam,
      },
    });
  }, [selectSource, selectedPaths]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && ["o", "p", "k"].includes(event.key.toLowerCase())) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, []);

  const handleToggle = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const handleSelect = (path: string, additive: boolean) => {
    setSelected((prev) => {
      const next = new Set(additive ? prev : []);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  return (
    <div className={cx(classes.root, classes.mobileStack)}>
      <aside className={classes.sidebar}>
        <div className={classes.sidebarHeader}>
          <div>
            <div className={classes.brand}>MCAP Navigator</div>
            <div className={classes.subBrand}>{tree?.name ?? "MCAP root"}</div>
          </div>
          <button
            className={classes.ghostButton}
            disabled={loading}
            onClick={loadTree}
            type="button"
          >
            Refresh
          </button>
        </div>

        <div>
          {sources.length > 0 || source ? (
            <select
              className={classes.ghostButton}
              aria-label="Storage"
              value={source}
              style={{ width: "100%" }}
              onChange={(event) => {
                const url = new URL(window.location.href);
                url.searchParams.delete("ds");
                if (event.target.value) url.searchParams.set("storage", event.target.value);
                else url.searchParams.delete("storage");
                window.location.assign(url);
              }}
            >
              {hasLocal && <option value="">Local folder</option>}
              {sources.map((label) => (
                <option key={label} value={label}>
                  {label}
                </option>
              ))}
            </select>
          ) : (
            <div className={classes.sectionTitle}>Files</div>
          )}
        </div>

        <div className={classes.treePanel}>
          {tree ? (
            <>
              {!tree.children?.length && <div className={classes.empty}>No MCAP files found</div>}
              <FileTree
                node={tree}
                expanded={expanded}
                selected={selected}
                onToggle={handleToggle}
                onSelect={handleSelect}
              />
            </>
          ) : loadError ? (
            <div className={classes.empty}>{loadError}</div>
          ) : (
            <div className={classes.empty}>Loading...</div>
          )}
        </div>
        {loadError && tree && <div className={classes.errorBanner}>{loadError}</div>}

        <div className={classes.selectionPanel}>
          <div className={classes.sectionTitle}>Selected</div>
          {selectedPaths.length ? (
            <ul className={classes.selectionList}>
              {selectedPaths.map((path) => (
                <li key={path} className={classes.selectionItem}>
                  {path}
                </li>
              ))}
            </ul>
          ) : (
            <div className={classes.empty}>No MCAP selected</div>
          )}
          <div className={classes.hint}>
            {selectedPaths.length
              ? "Click a file to load it into Lichtblick."
              : "Pick an MCAP file to load the viewer."}
          </div>
        </div>

        <div className={classes.toolsPanel}>
          <div className={classes.sectionTitle}>Tools</div>
          <div className={classes.toolsRow}>
            <button
              className={classes.toolButton}
              onClick={(event) => {
                setAddPanelAnchorEl(event.currentTarget);
              }}
              type="button"
              id="add-panel-button"
              aria-label="Add panel"
              title="Add panel"
            >
              <span className={classes.toolIcon}>
                <BuiltinIcon name="RectangularClipping" />
              </span>
            </button>
            <button
              className={classes.toolButton}
              aria-pressed={left.open && left.item === "panel-settings"}
              onClick={() =>
                sidebarActions.left.selectItem(
                  left.open && left.item === "panel-settings" ? undefined : "panel-settings",
                )
              }
              type="button"
              aria-label="Panel settings"
              title="Panel settings"
            >
              <span className={classes.toolIcon}>
                <BuiltinIcon name="PanelSettings" />
              </span>
            </button>
            <button
              className={classes.toolButton}
              aria-pressed={left.open && left.item === "extensions"}
              onClick={() =>
                sidebarActions.left.selectItem(
                  left.open && left.item === "extensions" ? undefined : "extensions",
                )
              }
              type="button"
              aria-label="Extensions"
              title="Extensions"
            >
              <span className={classes.toolIcon}>
                <BuiltinIcon name="AddIn" />
              </span>
            </button>
            <button
              className={classes.toolButton}
              aria-pressed={left.open && left.item === "layouts"}
              onClick={() =>
                sidebarActions.left.selectItem(
                  left.open && left.item === "layouts" ? undefined : "layouts",
                )
              }
              type="button"
              aria-label="Layouts"
              title="Layouts"
            >
              <span className={classes.toolIcon}>
                <BuiltinIcon name="FiveTileGrid" />
              </span>
            </button>
            <button
              className={classes.toolButton}
              aria-pressed={left.open && left.item === "topics"}
              onClick={() =>
                sidebarActions.left.selectItem(
                  left.open && left.item === "topics" ? undefined : "topics",
                )
              }
              type="button"
              aria-label="Topics"
              title="Topics"
            >
              <span className={classes.toolIcon}>
                <BuiltinIcon name="Flow" />
              </span>
            </button>
            <button
              className={classes.toolButton}
              aria-pressed={left.open && left.item === "alerts"}
              onClick={() =>
                sidebarActions.left.selectItem(
                  left.open && left.item === "alerts" ? undefined : "alerts",
                )
              }
              type="button"
              aria-label="Alerts"
              title="Alerts"
            >
              <span className={classes.toolIcon}>
                <BuiltinIcon name="ErrorBadge" />
              </span>
            </button>
            <button
              className={classes.toolButton}
              aria-pressed={right.open && right.item === "variables"}
              onClick={() =>
                sidebarActions.right.selectItem(
                  right.open && right.item === "variables" ? undefined : "variables",
                )
              }
              type="button"
              aria-label="Variables"
              title="Variables"
            >
              <span className={classes.toolIcon}>
                <BuiltinIcon name="Variable2" />
              </span>
            </button>
            <button
              className={classes.toolButton}
              aria-pressed={right.open && right.item === "logs-settings"}
              onClick={() =>
                sidebarActions.right.selectItem(
                  right.open && right.item === "logs-settings" ? undefined : "logs-settings",
                )
              }
              type="button"
              aria-label="Logs"
              title="Logs"
            >
              <span className={classes.toolIcon}>
                <BuiltinIcon name="BacklogList" />
              </span>
            </button>
            <button
              className={classes.toolButton}
              onClick={() => dialogActions.preferences.open()}
              type="button"
              aria-label="App settings"
              title="App settings"
            >
              <span className={classes.toolIcon}>
                <BuiltinIcon name="Settings" />
              </span>
            </button>
          </div>
        </div>
      </aside>

      <main className={classes.viewer}>
        <div className={classes.viewerHeader}>
          <div>
            <div className={classes.viewerTitle}>Lichtblick</div>
            <div className={classes.viewerSubtitle}>
              {selectedPaths.length
                ? `${selectedPaths.length} file(s) selected`
                : "Waiting for file selection"}
            </div>
          </div>
          <button
            className={classes.ghostButton}
            onClick={() => {
              if (selectedPaths.length) {
                const urls = selectedPaths.map((path) => buildFileUrl(path));
                selectSource("remote-file", {
                  type: "connection",
                  params: {
                    url: urls.join(","),
                  },
                });
              }
            }}
            type="button"
          >
            Reload
          </button>
        </div>
        <div className={classes.workspace}>
          <div className={classes.workspaceBody}>{children}</div>
        </div>
      </main>
      <AddPanelMenu
        anchorEl={addPanelAnchorEl ?? undefined}
        open={addPanelOpen}
        handleClose={() => {
          setAddPanelAnchorEl(null);
        }}
      />
    </div>
  );
}
