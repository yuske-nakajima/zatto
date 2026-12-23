import type { Entry } from "../server/session.js";
import type { CopyFeedback } from "./copy-feedback.js";
import { DocsView } from "./DocsView.js";
import { SearchWorkspace } from "./SearchWorkspace.js";
import type { SearchResultLocator } from "./search-navigation-url.js";
import type { DocsNavigation } from "./useDocsNavigation.js";
import type { ReviewThreads } from "./useReviewThreads.js";
import type { SearchNavigation } from "./useSearchNavigation.js";
import { type LinkedPages, Viewer } from "./Viewer.js";

interface AppViewerProps {
  search: SearchNavigation;
  docs: DocsNavigation;
  selectedEntry: Entry | null;
  reloadVersion: number;
  onPreviewLoad: (isLoaded: boolean) => void;
  isFilePanelVisible: boolean;
  isCovered: boolean;
  copyFeedback: CopyFeedback | null;
  canPickFiles: boolean;
  isFilePickerOpen: boolean;
  onSelect: (entryId: string, locator: SearchResultLocator | null) => void;
  onToggleFilePanel: () => void;
  onCopyPath: (path: string) => void;
  onRemove: (id: string) => void;
  onPickFiles: () => void;
  review?: ReviewThreads;
  linkedPages: LinkedPages;
  requestedThreadId: string | null;
  onRequestedThreadOpened: () => void;
  panelRequest: number;
}

export function AppViewer({
  search,
  docs,
  selectedEntry,
  reloadVersion,
  onPreviewLoad,
  isFilePanelVisible,
  isCovered,
  copyFeedback,
  canPickFiles,
  isFilePickerOpen,
  onSelect,
  onToggleFilePanel,
  onCopyPath,
  onRemove,
  onPickFiles,
  review,
  linkedPages,
  requestedThreadId,
  onRequestedThreadOpened,
  panelRequest,
}: AppViewerProps) {
  return (
    <>
      {docs.isVisible && <DocsView navigation={docs} />}
      <SearchWorkspace
        navigation={search}
        isFilePanelVisible={isFilePanelVisible}
        onSelect={onSelect}
        onToggleFilePanel={onToggleFilePanel}
      />
      <Viewer
        isHidden={search.isVisible || docs.isVisible}
        isCovered={isCovered}
        filePanelButtonRef={search.viewerPanelButtonRef}
        previewTarget={search.previewTarget}
        searchQuery={search.query}
        selectedEntry={selectedEntry}
        reloadVersion={reloadVersion}
        onPreviewLoad={onPreviewLoad}
        isFilePanelVisible={isFilePanelVisible}
        copyFeedback={copyFeedback}
        canPickFiles={canPickFiles}
        isFilePickerOpen={isFilePickerOpen}
        onToggleFilePanel={onToggleFilePanel}
        onCopyPath={onCopyPath}
        onRemove={onRemove}
        onPickFiles={onPickFiles}
        review={review}
        linkedPages={linkedPages}
        requestedThreadId={requestedThreadId}
        onRequestedThreadOpened={onRequestedThreadOpened}
        panelRequest={panelRequest}
      />
    </>
  );
}
