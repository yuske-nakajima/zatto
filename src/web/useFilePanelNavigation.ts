import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type FilePanelView,
  readFilePanelView,
  storeFilePanelView,
} from "./file-panel-model.js";
import { NAVIGATION_PARAMETERS } from "./main-view-url.js";
import { isNarrowScreen, subscribeNarrowScreen } from "./narrow-screen.js";

const FILE_VIEW_PARAMETER = "fileView";
const PANEL_PARAMETER = "panel";
const NARROW_VIEW_PARAMETER = "show";

/** 一覧とプレビューの片方だけを出す狭い画面で、出しているほう。 */
type NarrowView = "list" | "preview";

interface FilePanelLocation {
  view: FilePanelView;
  isPanelOpen: boolean;
  narrowView: NarrowView;
}

/**
 * ファイルパネルの表示方式と開閉をURL履歴へ同期する。
 * 広い画面でのパネルの開閉と、狭い画面での一覧とプレビューの切り替えは、幅が変わっても混ざらないよう別に持つ。
 *
 * @param beforePush - 新しい履歴を作る直前に保留中の状態を保存する処理
 * @returns 現在のパネル状態と履歴対応の更新処理
 */
export function useFilePanelNavigation(beforePush: () => void) {
  const [initialLocation] = useState(() => readLocation(true));
  const [view, setViewState] = useState(initialLocation.view);
  const [isPanelOpen, setIsPanelOpen] = useState(initialLocation.isPanelOpen);
  const [narrowView, setNarrowView] = useState(initialLocation.narrowView);
  const isNarrow = useSyncExternalStore(subscribeNarrowScreen, isNarrowScreen);
  const isVisible = isNarrow ? narrowView === "list" : isPanelOpen;

  useEffect(() => {
    replaceLocation(initialLocation);
    storeFilePanelView(initialLocation.view);
  }, [initialLocation]);

  const restoreFromHistory = useEffectEvent(() => {
    const location = readLocation(false);
    setViewState(location.view);
    setIsPanelOpen(location.isPanelOpen);
    setNarrowView(location.narrowView);
    storeFilePanelView(location.view);
    replaceLocation(location);
  });

  const syncScreenWidth = useEffectEvent(() =>
    replaceLocation({ view, isPanelOpen, narrowView }),
  );

  useEffect(() => subscribeNarrowScreen(() => syncScreenWidth()), []);

  useEffect(() => {
    window.addEventListener("popstate", restoreFromHistory);
    return () => window.removeEventListener("popstate", restoreFromHistory);
  }, []);

  function setView(nextView: FilePanelView): void {
    if (nextView === view) return;
    beforePush();
    pushLocation({ view: nextView, isPanelOpen, narrowView });
    setViewState(nextView);
    storeFilePanelView(nextView);
  }

  function setIsVisible(nextIsVisible: boolean): void {
    if (nextIsVisible === isVisible) return;
    beforePush();
    const next: FilePanelLocation = isNarrow
      ? { view, isPanelOpen, narrowView: nextIsVisible ? "list" : "preview" }
      : { view, isPanelOpen: nextIsVisible, narrowView };
    pushLocation(next);
    setIsPanelOpen(next.isPanelOpen);
    setNarrowView(next.narrowView);
  }

  /**
   * 狭い画面で、選んだファイルのプレビューへ移る。広い画面の表示は変わらない。
   *
   * @param mode - ファイルの選択で履歴が増えたなら replace、増えていなければ push
   */
  function showPreviewAfterSelection(mode: "push" | "replace"): void {
    if (narrowView === "preview") return;
    setNarrowView("preview");
    if (isNarrow)
      writeLocation({ view, isPanelOpen, narrowView: "preview" }, mode, false);
  }

  return {
    view,
    isNarrow,
    isVisible,
    showPreviewAfterSelection,
    setView,
    setIsVisible,
    toggleVisibility: () => setIsVisible(!isVisible),
  };
}

function readLocation(useStoredPreference: boolean): FilePanelLocation {
  try {
    const parameters = new URL(window.location.href).searchParams;
    const fileView = parameters.get(FILE_VIEW_PARAMETER);
    const panel = parameters.get(PANEL_PARAMETER);
    return {
      view:
        fileView === "favorites"
          ? "favorites"
          : fileView === "folders"
            ? "directories"
            : fileView === null && useStoredPreference
              ? readFilePanelView()
              : "list",
      isPanelOpen: panel !== "closed",
      narrowView: readNarrowView(parameters),
    };
  } catch {
    return { view: "list", isPanelOpen: true, narrowView: "list" };
  }
}

function readNarrowView(parameters: URLSearchParams): NarrowView {
  // 広い画面ではプレビューが見えているため、狭くしたときもプレビューを残す
  if (!isNarrowScreen()) return "preview";
  const show = parameters.get(NARROW_VIEW_PARAMETER);
  if (show === "list" || show === "preview") return show;
  return parameters.has(NAVIGATION_PARAMETERS.entry) ? "preview" : "list";
}

function replaceLocation(location: FilePanelLocation): void {
  writeLocation(location, "replace", true);
}

function pushLocation(location: FilePanelLocation): void {
  writeLocation(location, "push", false);
}

function writeLocation(
  location: FilePanelLocation,
  mode: "push" | "replace",
  preserveExplicitDefaults: boolean,
): void {
  try {
    const url = new URL(window.location.href);
    const fileView = url.searchParams.get(FILE_VIEW_PARAMETER);
    const panel = url.searchParams.get(PANEL_PARAMETER);
    setParameter(
      url,
      FILE_VIEW_PARAMETER,
      location.view === "favorites"
        ? "favorites"
        : location.view === "directories"
          ? "folders"
          : preserveExplicitDefaults && fileView === "list"
            ? "list"
            : null,
    );
    setParameter(
      url,
      PANEL_PARAMETER,
      !location.isPanelOpen
        ? "closed"
        : preserveExplicitDefaults && panel === "open"
          ? "open"
          : null,
    );
    // 一覧を見ている間も URL にファイルの指定が入るため、一覧であることを明示する
    const impliesPreview = url.searchParams.has(NAVIGATION_PARAMETERS.entry);
    setParameter(
      url,
      NARROW_VIEW_PARAMETER,
      !isNarrowScreen() || (location.narrowView === "preview" && impliesPreview)
        ? null
        : location.narrowView,
    );
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    if (nextUrl === currentUrl()) return;
    window.history[`${mode}State`](window.history.state, "", nextUrl);
  } catch {
    return;
  }
}

function setParameter(url: URL, name: string, value: string | null): void {
  if (value === null) url.searchParams.delete(name);
  else url.searchParams.set(name, value);
}

function currentUrl(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}
