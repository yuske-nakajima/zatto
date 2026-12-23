import zattoLogoBlack from "./assets/zatto-logo-black.png";
import zattoLogoWhite from "./assets/zatto-logo-white.png";

interface FilePanelHeaderProps {
  fileCount: number;
}

/**
 * Renders the application branding in either color scheme, with the size of the workspace.
 * @param props - Number of files in the displayed workspace
 * @returns Sidebar branding
 * @throws Never
 */
export function FilePanelHeader({ fileCount }: FilePanelHeaderProps) {
  const DARK_COLOR_SCHEME = "(prefers-color-scheme: dark)";
  return (
    <header className="sidebar-header">
      <h1>
        <picture>
          <source media={DARK_COLOR_SCHEME} srcSet={zattoLogoWhite} />
          <img src={zattoLogoBlack} alt="zatto" />
        </picture>
      </h1>
      <span className="entry-count">
        <strong>{fileCount}</strong> {fileCount === 1 ? "file" : "files"}
      </span>
    </header>
  );
}
