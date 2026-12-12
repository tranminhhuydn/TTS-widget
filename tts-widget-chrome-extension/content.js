/* TTS-widget Chrome Extension content entry.
 * Runs in the extension isolated world; it does not modify host page scripts.
 */
(function () {
  "use strict";

  // YouTube narration uses the native YouTube player controls and a separate hybrid engine.
  const isYouTubeWatch = location.hostname.endsWith("youtube.com") && location.pathname === "/watch";
  if (isYouTubeWatch && window.TTSYouTubeHybrid) {
    window.TTSYouTubeHybrid.init();
    return;
  }

  // If the widget already exists, restore it without creating a second instance.
  const existingRoot = document.querySelector(".tts-widget-root");
  if (existingRoot) {
    // A previously hidden reader may retain its open-state class. Close it
    // before restoring the launcher so reactivation always shows the speaker.
    existingRoot.querySelector("#closeBtn")?.click();
    existingRoot.classList.remove("reader-open");
    existingRoot.querySelector("#ttsWidgetReader")?.classList.remove("open");
    existingRoot.style.removeProperty("display");
    existingRoot.dataset.extensionActive = "true";
    window.TTSWidget?.applyAppearance?.();
    const launcher = existingRoot.querySelector("#openReaderBtn");
    if (launcher) {
      launcher.style.setProperty("display", "inline-flex", "important");
      launcher.style.setProperty("visibility", "visible", "important");
      launcher.style.setProperty("opacity", "1", "important");
    }
    return;
  }

  if (!window.TTSWidget || typeof window.TTSWidget.init !== "function") {
    console.error("[TTS-widget Extension] Không tải được lõi TTS-widget.");
    return;
  }

  function findContentSelector() {
    const host = location.hostname.toLowerCase();
    const isAiConversation =
      host === "chatgpt.com" ||
      host.endsWith(".chatgpt.com") ||
      host === "chat.openai.com" ||
      host === "gemini.google.com" ||
      host.endsWith(".gemini.google.com");

    const readableBlockSelector = "main, article, section, #container, .container, #content, .content, p, h1, h2, h3, h4, h5, h6, li, blockquote, pre";
    const hasReadableBlocks = (element) =>
      !!element &&
      (element.matches(readableBlockSelector) || !!element.querySelector(readableBlockSelector)) &&
      (element.innerText || element.textContent || "").trim().length > 0;

    // AI chat pages need a stable main root because messages are appended.
    if (isAiConversation) {
      const main = document.querySelector("main");
      if (hasReadableBlocks(main)) return "main";
    }

    // Choose the highest-priority available root. ReaderManager builds the
    // complete ordered block array and removes overlapping descendants.
    const contentSelectors = ["main", "article", "section", "#container", ".container", "#content", ".content"];
    for (const candidateSelector of contentSelectors) {
      const candidate = document.querySelector(candidateSelector);
      if (hasReadableBlocks(candidate)) return candidateSelector;
    }

    const body = document.body;
    if (hasReadableBlocks(body)) return "body";
    return null;
  }

  const selector = findContentSelector();
  if (!selector) {
    console.info("[TTS-widget Extension] Không tìm thấy vùng nội dung phù hợp trên trang này.");
    return;
  }

  const widget = window.TTSWidget.init({ contentSelector: selector });
  const root = document.querySelector(".tts-widget-root");
  if (root && widget) {
    root.dataset.extensionActive = "true";
    root.dataset.contentSelector = selector;
    console.info("[TTS-widget Extension] Đã kích hoạt trên:", location.href, "| vùng nội dung:", selector);
  }
})();
