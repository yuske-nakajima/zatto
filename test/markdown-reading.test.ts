import { JSDOM } from "jsdom";
import { describe, expect, test, vi } from "vitest";
import { codeTokens } from "../src/server/code-tokens.js";
import { renderMarkdownDocument } from "../src/server/markdown-view.js";

function page(source: string, prepare?: (window: Window) => void): JSDOM {
  return new JSDOM(renderMarkdownDocument(source, "Page"), {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    beforeParse(window) {
      prepare?.(window as unknown as Window);
    },
  });
}

/** jsdom は画像を読み込まず大きさも持たないため、読み込んだ状態を作る */
function withImageSize(width: number, height: number) {
  return (window: Window) => {
    const prototype = (
      window as unknown as { HTMLImageElement: typeof HTMLImageElement }
    ).HTMLImageElement.prototype;
    for (const [name, value] of Object.entries({
      complete: true,
      naturalWidth: width,
      naturalHeight: height,
      width,
      height,
    }))
      Object.defineProperty(prototype, name, { value });
    const element = (window as unknown as { HTMLElement: typeof HTMLElement })
      .HTMLElement.prototype;
    Object.defineProperty(element, "clientWidth", { value: 1000 });
    Object.defineProperty(element, "clientHeight", { value: 500 });
  };
}

describe("見出しの目印", () => {
  function ids(source: string): string[] {
    const { document } = new JSDOM(renderMarkdownDocument(source, "")).window;
    return [...document.querySelectorAll("h1, h2, h3")].map(({ id }) => id);
  }

  test("GitHub と同じ規則で付け、同じ見出しには番号を足す", () => {
    expect(
      ids(
        [
          "# API の使い方 (v1.2)",
          "## `code` & **太字**",
          "## [Link](x.md) snake_case",
          "## 設定",
          "## 設定",
          "## 設定-1",
          "## 設定",
          "## 🎉",
          "## Foo &mdash; Bar&nbsp;Baz",
          "## <kbd>&#9999999;</kbd> key",
          "## ![logo](logo.png) Setup",
        ].join("\n\n"),
      ),
    ).toEqual([
      "api-の使い方-v12",
      "code--太字",
      "link-snake_case",
      "設定",
      "設定-1",
      "設定-1-1",
      "設定-2",
      "",
      "foo--barbaz",
      "-key",
      "-setup",
    ]);
  });

  test("文書内のリンクの行き先になる", () => {
    const { document } = page("[移る](#設定)\n\n## 設定\n").window;
    const href = document.querySelector("a")?.getAttribute("href") ?? "";
    expect(document.getElementById(decodeURIComponent(href.slice(1)))).toBe(
      document.querySelector("h2"),
    );
  });
});

describe("コードの色分け", () => {
  test("言語の指定に応じて、元のコードの位置で色を返す", () => {
    const code = 'const a = "<b>&"; // 注\n';
    const parts = codeTokens(code, "ts title=x")
      .split(" ")
      .map((token) => {
        const [color, start, end] = token.split(":");
        return [color, code.slice(Number(start), Number(end))];
      });
    expect(parts).toEqual([
      ["keyword", "const"],
      ["string", '"<b>&"'],
      ["comment", "// 注"],
    ]);
  });

  test("埋め込みの式は文字列の色にしない", () => {
    const code = `\`a\${b}\``;
    expect(codeTokens(code, "js")).toBe("string:0:2 string:6:7");
  });

  test("指定なし・未対応の言語・長すぎるコードは色を付けない", () => {
    expect(codeTokens("const a = 1", undefined)).toBe("");
    expect(codeTokens("const a = 1", "nolang")).toBe("");
    expect(codeTokens("const a = 1;".repeat(5_000), "js")).toBe("");
    expect(codeTokens(`const a = "${"Zm9v".repeat(50)}";`, "js")).toBe("");
    expect(codeTokens(`const a = 1;${"\n".repeat(200)}`, "js")).toBe("");
  });

  test("コードは 1 つの文字のまとまりのまま出力する", () => {
    const { document } = page("```js\nconst a = 1;\n```\n").window;
    const code = document.querySelector("code");
    expect(code?.dataset.tokens).toContain("keyword:0:5");
    expect(code?.childNodes).toHaveLength(1);
  });
});

describe("コードのコピー", () => {
  const source = "`短い`\n\n```sh\nls <a>\npwd\n```\n\n```mermaid\nA\n```\n";

  test("コードブロックだけにボタンを出し、最後の改行を除いてコピーする", async () => {
    const writeText = vi.fn(async () => {});
    const { document } = page(source, (window) => {
      Object.defineProperty(window.navigator, "clipboard", {
        value: { writeText },
      });
      Object.assign(window, {
        matchMedia: () => ({ matches: false, addEventListener() {} }),
        mermaid: { initialize() {}, render: async () => ({ svg: "" }) },
      });
    }).window;
    const buttons =
      document.querySelectorAll<HTMLButtonElement>(".zatto-code-copy");
    expect(buttons).toHaveLength(1);
    const outer = vi.fn();
    document.addEventListener("click", outer);
    buttons[0]?.click();
    await vi.waitFor(() => expect(buttons[0]?.dataset.state).toBe("copied"));
    expect(writeText).toHaveBeenCalledWith("ls <a>\npwd");
    expect(outer).not.toHaveBeenCalled();
    expect(buttons[0]?.textContent).toBe("");
  });

  test("Clipboard API がなければ選択してコピーし、できなければ失敗を示す", async () => {
    for (const [result, state] of [
      [true, "copied"],
      [false, "failed"],
    ] as const) {
      const { document } = page("```\na\n```\n").window;
      let selected = "";
      document.execCommand = () => {
        selected = document.querySelector("textarea")?.value ?? "";
        return result;
      };
      const button =
        document.querySelector<HTMLButtonElement>(".zatto-code-copy");
      button?.click();
      await vi.waitFor(() => expect(button?.dataset.state).toBe(state));
      expect(selected).toBe("a");
      expect(document.querySelector("textarea")).toBeNull();
    }
  });
});

describe("画像の拡大", () => {
  function pointer(
    window: JSDOM["window"],
    target: Element,
    type: string,
    x: number,
    y: number,
    id = 1,
  ): void {
    const event = new window.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
    });
    Object.defineProperty(event, "pointerId", { value: id });
    target.dispatchEvent(event);
  }

  function openImage(width = 2000, height = 500) {
    const { window } = page("![図](a.png)\n", withImageSize(width, height));
    const { document } = window;
    const source = document.querySelector<HTMLImageElement>("img");
    source?.click();
    const overlay = document.querySelector<HTMLElement>(".zatto-image-overlay");
    const image = overlay?.querySelector("img");
    if (!overlay || !image || !source) throw new Error("not opened");
    return { window, document, source, overlay, image };
  }

  test("収まる大きさで開き、クリックと Esc で閉じる", () => {
    const { window, document, source, overlay, image } = openImage();
    expect(image.style.width).toBe("1000px");
    expect(image.style.height).toBe("250px");
    expect(image.style.top).toBe("125px");
    overlay.click();
    expect(document.querySelector(".zatto-image-overlay")).toBeNull();
    expect(document.activeElement).toBe(source);

    source.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
    expect(document.querySelector(".zatto-image-overlay")).not.toBeNull();
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    document.body.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    expect(document.querySelector(".zatto-image-overlay")).toBeNull();
    expect(outer).not.toHaveBeenCalled();
  });

  test("ホイールでカーソルの位置を中心に拡大し、上限と下限で止める", () => {
    const { window, overlay, image } = openImage();
    const wheel = (deltaY: number, clientX: number) =>
      overlay.dispatchEvent(
        new window.WheelEvent("wheel", {
          deltaY,
          clientX,
          clientY: 250,
          cancelable: true,
        }),
      );
    wheel(-500 * Math.log(2), 0);
    expect(Number.parseFloat(image.style.width)).toBeCloseTo(2000);
    expect(Number.parseFloat(image.style.left)).toBeCloseTo(0);
    wheel(-100_000, 500);
    expect(Number.parseFloat(image.style.width)).toBeCloseTo(8000);
    wheel(100_000, 500);
    expect(image.style.width).toBe("1000px");
    expect(image.style.left).toBe("0px");
  });

  test("縦に長い画像は、実寸の 2 倍まで拡大できる", () => {
    const { window, document, image } = openImage(1000, 10_000);
    expect(image.style.height).toBe("500px");
    for (let count = 0; count < 40; count += 1)
      document.body.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "+", bubbles: true }),
      );
    expect(Number.parseFloat(image.style.height)).toBeCloseTo(20_000);
  });

  test("ドラッグで端まで動かし、離しても閉じない", () => {
    const { window, document, overlay, image } = openImage();
    document.body.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "+", bubbles: true }),
    );
    pointer(window, overlay, "pointerdown", 500, 250);
    pointer(window, overlay, "pointermove", 550, 250);
    expect(Number.parseFloat(image.style.left)).toBeCloseTo(-75);
    pointer(window, overlay, "pointermove", 5000, 250);
    expect(Number.parseFloat(image.style.left)).toBeCloseTo(0);
    pointer(window, overlay, "pointerup", 5000, 250);
    overlay.click();
    expect(document.querySelector(".zatto-image-overlay")).not.toBeNull();

    pointer(window, overlay, "pointerdown", 500, 250);
    pointer(window, overlay, "pointermove", 503, 250);
    pointer(window, overlay, "pointerup", 503, 250);
    overlay.click();
    expect(document.querySelector(".zatto-image-overlay")).toBeNull();
  });

  test("2 本指の間隔で拡大縮小する", () => {
    const { window, overlay, image } = openImage();
    pointer(window, overlay, "pointerdown", 400, 250, 1);
    pointer(window, overlay, "pointerdown", 600, 250, 2);
    pointer(window, overlay, "pointermove", 800, 250, 2);
    expect(Number.parseFloat(image.style.width)).toBeCloseTo(2000);
  });

  test("リンクの付いた画像とアイコンは開かない", () => {
    const linked = page(
      "[![図](a.png)](b.md)\n",
      withImageSize(200, 200),
    ).window;
    expect(linked.document.querySelector("[data-zatto-zoom]")).toBeNull();
    const icon = page("![印](a.png)\n", withImageSize(16, 16)).window;
    expect(icon.document.querySelector("[data-zatto-zoom]")).toBeNull();
    const badge = page("![印](a.png)\n", withImageSize(100, 20)).window;
    expect(badge.document.querySelector("[data-zatto-zoom]")).not.toBeNull();
  });
});
