const $ = (selector) => document.querySelector(selector);
const form = $("#searchForm");
const input = $("#searchInput");
const results = $("#results");
const resultsSection = $("#resultsSection");
const emptyState = $("#emptyState");
const summary = $("#resultSummary");
const template = $("#bookCardTemplate");
const toast = $("#toast");
let books = [];
let activeFilter = "all";
let deferredInstall;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

const escapeText = (value = "") => String(value).trim();

function notify(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function bestFormat(formats = {}) {
  const preferred = [
    ["application/epub+zip", "EPUB"],
    ["application/pdf", "PDF"],
    ["text/html; charset=utf-8", "HTML"],
    ["text/plain; charset=utf-8", "TXT"],
    ["text/plain", "TXT"]
  ];
  for (const [mime, label] of preferred) {
    if (formats[mime] && !formats[mime].includes(".zip")) return { url: formats[mime], label };
  }
  return null;
}

async function searchGutenberg(query) {
  const response = await fetch(`https://gutendex.com/books/?search=${encodeURIComponent(query)}`);
  if (!response.ok) throw new Error("Gutenberg 暂时不可用");
  const data = await response.json();
  return data.results.slice(0, 12).map((book) => ({
    id: `g-${book.id}`,
    type: "download",
    source: "GUTENBERG",
    title: book.title,
    author: book.authors.map((a) => a.name).join("、") || "作者不详",
    year: book.authors[0]?.birth_year || "",
    languages: book.languages.map((x) => x.toUpperCase()).join(" · "),
    cover: book.formats["image/jpeg"],
    download: bestFormat(book.formats),
    detail: `https://www.gutenberg.org/ebooks/${book.id}`
  })).filter((book) => book.download);
}

async function searchOpenLibrary(query) {
  const fields = "key,title,author_name,first_publish_year,cover_i,language,ebook_access";
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&fields=${fields}&limit=16`;
  const response = await fetch(url);
  if (!response.ok) throw new Error("Open Library 暂时不可用");
  const data = await response.json();
  return data.docs.slice(0, 16).map((book) => ({
    id: `ol-${book.key}`,
    type: "catalog",
    source: "OPEN LIBRARY",
    title: book.title,
    author: book.author_name?.slice(0, 2).join("、") || "作者不详",
    year: book.first_publish_year || "",
    languages: book.language?.slice(0, 2).map((x) => x.toUpperCase()).join(" · ") || "",
    cover: book.cover_i ? `https://covers.openlibrary.org/b/id/${book.cover_i}-L.jpg` : "",
    detail: `https://openlibrary.org${book.key}`
  }));
}

function renderBooks() {
  const visible = books.filter((book) => activeFilter === "all" || book.type === activeFilter);
  results.replaceChildren();
  summary.textContent = `${books.filter((b) => b.type === "download").length} 本可直接下载 · ${books.length} 条结果`;

  if (!visible.length) {
    results.innerHTML = `<p class="loading">这个分类里暂时没有结果。</p>`;
    return;
  }

  visible.forEach((book) => {
    const card = template.content.cloneNode(true);
    const img = card.querySelector(".cover");
    if (book.cover) {
      img.src = book.cover;
      img.alt = `${book.title}封面`;
      img.onerror = () => img.removeAttribute("src");
    }
    card.querySelector(".source-badge").textContent = book.source;
    card.querySelector(".book-meta").textContent = [book.year, book.languages].filter(Boolean).join(" · ") || "开放书目";
    card.querySelector(".book-title").textContent = escapeText(book.title);
    card.querySelector(".book-author").textContent = escapeText(book.author);
    const actions = card.querySelector(".book-actions");

    if (book.download) {
      const download = document.createElement("button");
      download.className = "action primary";
      download.textContent = isIOS ? "存到“文件”" : `保存 ${book.download.label}`;
      download.addEventListener("click", (event) => saveBook(book, isIOS, event.currentTarget));
      actions.append(download);

      if (navigator.share && !isIOS) {
        const share = document.createElement("button");
        share.className = "action";
        share.textContent = "发送";
        share.addEventListener("click", (event) => saveBook(book, true, event.currentTarget));
        actions.append(share);
      }
    } else {
      const detail = document.createElement("a");
      detail.className = "action primary";
      detail.textContent = "查看书目";
      detail.href = book.detail;
      detail.target = "_blank";
      detail.rel = "noopener";
      actions.append(detail);
    }
    results.append(card);
  });
}

async function saveBook(book, share, button) {
  const original = button?.textContent;
  if (button) { button.disabled = true; button.textContent = "准备中…"; }
  try {
    const response = await fetch(book.download.url);
    if (!response.ok) throw new Error("文件获取失败");
    const blob = await response.blob();
    const safeName = book.title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 80);
    const ext = book.download.label.toLowerCase();
    const file = new File([blob], `${safeName}.${ext}`, { type: blob.type });

    if (share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ title: book.title, text: `${book.title} — ${book.author}`, files: [file] });
      notify("已交给系统分享");
    } else {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify("下载已开始");
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      window.open(book.download.url, "_blank", "noopener");
      notify("已打开原始下载地址");
    }
  } finally {
    if (button) { button.disabled = false; button.textContent = original; }
  }
}

async function runSearch(query) {
  input.value = query;
  emptyState.hidden = true;
  resultsSection.hidden = false;
  results.innerHTML = `<p class="loading">正在翻找书架…</p>`;
  resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });

  const settled = await Promise.allSettled([searchGutenberg(query), searchOpenLibrary(query)]);
  books = settled.flatMap((result) => result.status === "fulfilled" ? result.value : []);
  renderBooks();
  if (!books.length) notify(navigator.onLine ? "没有找到匹配结果" : "当前离线，请联网后搜索");
  else if (settled.some((r) => r.status === "rejected")) notify("一个书源暂时没有响应，已展示其余结果");
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const query = input.value.trim();
  if (query) runSearch(query);
});

document.querySelectorAll("[data-query]").forEach((button) => {
  button.addEventListener("click", () => runSearch(button.dataset.query));
});

$("#sourceTabs").addEventListener("click", (e) => {
  const button = e.target.closest("button[data-filter]");
  if (!button) return;
  activeFilter = button.dataset.filter;
  document.querySelectorAll("#sourceTabs button").forEach((x) => x.classList.toggle("active", x === button));
  renderBooks();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstall = event;
  $("#installBtn").hidden = false;
});

if (isIOS && !isStandalone) {
  $("#installBtn").hidden = false;
  $("#installBtn").textContent = "添加到主屏幕";
}

function setInstallSheet(open) {
  $("#installSheet").hidden = !open;
  document.body.style.overflow = open ? "hidden" : "";
}

$("#installBtn").addEventListener("click", async () => {
  if (isIOS) {
    setInstallSheet(true);
    return;
  }
  if (deferredInstall) {
    deferredInstall.prompt();
    await deferredInstall.userChoice;
    deferredInstall = null;
    $("#installBtn").hidden = true;
  }
});

$("#closeInstallSheet").addEventListener("click", () => setInstallSheet(false));
$("#gotItButton").addEventListener("click", () => setInstallSheet(false));
$("#installSheet").addEventListener("click", (event) => {
  if (event.target === $("#installSheet")) setInstallSheet(false);
});

function updateOnlineState() {
  const online = navigator.onLine;
  $("#onlineDot").classList.toggle("offline", !online);
  $("#onlineText").textContent = online ? "在线" : "离线模式";
}
window.addEventListener("online", updateOnlineState);
window.addEventListener("offline", updateOnlineState);
updateOnlineState();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js"));
}
