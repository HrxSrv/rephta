const TOKEN_STORAGE_KEY = "rephta_author_token";

const state = {
  authors: [],
  poems: [],
  museum: {
    loaded: false,
    wrapped: null,
    quotes: [],
    chronicles: [],
    wiki: [],
    alliances: [],
  },
  quoteCategory: "All",
  quoteAuthor: "all",
  wikiCategory: "All",
  wikiSearch: "",
  loading: true,
  dbConfigured: true,
  dataSource: "supabase",
  script: "en", // Default to English (Romanized); toggleable to "hi" (Devanagari)
  formFilter: "all",
  sort: "latest",
  search: "",
  authorFilterForm: "all",
  currentAuthor: null,
  authToken: localStorage.getItem(TOKEN_STORAGE_KEY) || "",
  editingPoemId: null,
};

const appEl = document.getElementById("app");
const searchInput = document.getElementById("globalSearch");
const toastEl = document.getElementById("toast");
const headerAuthBtn = document.getElementById("headerAuthBtn");
const footerStatsEl = document.getElementById("footerStats");

let toastTimer = null;

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2400);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getAuthorById(id) {
  return state.authors.find((a) => a.id === id);
}

function getPoemsByAuthor(authorId) {
  return state.poems.filter((p) => p.authorId === authorId);
}

function getPoemText(poem, script = state.script) {
  return script === "hi" ? poem.hi : poem.en;
}

function getPoemTitle(poem, script = state.script) {
  return script === "hi" ? poem.titleHi : poem.titleEn;
}

function getExcerpt(text, maxLines = 4) {
  const lines = String(text || "").split("\n").filter((l) => l.trim().length > 0);
  if (lines.length <= maxLines) return lines.join("\n");
  return lines.slice(0, maxLines).join("\n") + "\n…";
}

function parseRoute() {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const [pathPart, queryPart] = raw.split("?");
  const params = new URLSearchParams(queryPart || "");
  const parts = pathPart.split("/").filter(Boolean);

  if (parts.length === 0) return { view: "feed", params };
  if (parts[0] === "poets") return { view: "poets", params };
  if (parts[0] === "wrapped") return { view: "wrapped", params };
  if (parts[0] === "quotes") return { view: "quotes", params };
  if (parts[0] === "chronicles") return { view: "chronicles", params };
  if (parts[0] === "wiki") return { view: "wiki", params };
  if (parts[0] === "alliances") return { view: "alliances", params };
  if (parts[0] === "studio") return { view: "studio", params };
  if (parts[0] === "poet" && parts[1]) {
    return { view: "poet", authorId: decodeURIComponent(parts[1]), params };
  }
  if (parts[0] === "poem" && parts[1]) {
    return { view: "poem", poemId: decodeURIComponent(parts[1]), params };
  }
  return { view: "feed", params };
}

function updateHeaderUI(route) {
  document.querySelectorAll(".nav-link").forEach((link) => {
    const target = link.dataset.nav;
    const isActive =
      (target === "feed" && route.view === "feed") ||
      (target === "poets" && (route.view === "poets" || route.view === "poet")) ||
      target === route.view;
    link.classList.toggle("active", isActive);
  });

  document.querySelectorAll(".script-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.script === state.script);
  });

  if (headerAuthBtn) {
    if (state.currentAuthor) {
      headerAuthBtn.classList.add("signed-in");
      headerAuthBtn.innerHTML = `<span class="auth-chip-dot" style="background:${state.currentAuthor.accent}">${escapeHtml(state.currentAuthor.initials)}</span><span>${escapeHtml(state.currentAuthor.penName)}</span>`;
    } else {
      headerAuthBtn.classList.remove("signed-in");
      headerAuthBtn.textContent = "Author Login";
    }
  }

  if (footerStatsEl) {
    const activeCount = state.authors.filter((a) => !a.isRedacted).length;
    footerStatsEl.textContent = `${state.poems.length} Works · ${activeCount} Poets · English & Devanagari`;
  }
}

function getFilteredFeedPoems() {
  const q = state.search.trim().toLowerCase();
  let list = state.poems.filter((poem) => {
    if (state.formFilter !== "all" && poem.form !== state.formFilter) {
      return false;
    }
    if (!q) return true;
    return (
      poem.titleEn.toLowerCase().includes(q) ||
      poem.titleHi.toLowerCase().includes(q) ||
      poem.en.toLowerCase().includes(q) ||
      poem.hi.toLowerCase().includes(q) ||
      poem.author.toLowerCase().includes(q)
    );
  });

  if (state.sort === "oldest") {
    list = [...list].sort((a, b) => a.date.localeCompare(b.date));
  } else {
    list = [...list].sort((a, b) => b.date.localeCompare(a.date));
  }
  return list;
}

function renderFeed() {
  const featured = state.poems[0];
  const featuredAuthor = featured ? getAuthorById(featured.authorId) : null;
  const featuredLines = featured
    ? getPoemText(featured).split("\n").slice(0, 2).join("\n")
    : "";
  const isHi = state.script === "hi";
  const hiClass = isHi ? "is-hi" : "";

  const poems = getFilteredFeedPoems();
  const nazmCount = state.poems.filter((p) => p.form === "nazm").length;
  const sherCount = state.poems.filter((p) => p.form === "sher").length;

  const poetsStripHtml = state.authors
    .filter((a) => !a.isRedacted)
    .map((author) => {
      const works = getPoemsByAuthor(author.id);
      const nCount = works.filter((w) => w.form === "nazm").length;
      const sCount = works.filter((w) => w.form === "sher").length;
      return `
      <a href="#/poet/${author.id}" class="poet-chip-card">
        <span class="poet-avatar" style="background:${author.accent}">${escapeHtml(author.initials)}</span>
        <div class="poet-chip-info">
          <div class="poet-chip-name">
            ${escapeHtml(author.name)}
            <span class="poet-pen">${escapeHtml(author.penName)}</span>
          </div>
          <div class="poet-chip-count">${works.length} works · ${nCount} Nazm${sCount ? ` · ${sCount} Sher` : ""}</div>
        </div>
      </a>
    `;
    })
    .join("");

  const cardsHtml = state.loading
    ? `<div class="empty-state" style="grid-column: 1 / -1">Loading archive…</div>`
    : poems.length
    ? poems
        .map((poem) => {
          const author = getAuthorById(poem.authorId) || {
            id: poem.authorId,
            name: poem.author,
            initials: poem.author.slice(0, 2).toUpperCase(),
            accent: "#1E3A5F",
          };
          const title = getPoemTitle(poem);
          const excerpt = getExcerpt(getPoemText(poem), poem.form === "sher" ? 5 : 4);
          return `
            <article class="poem-card">
              <div class="poem-card-top">
                <span class="form-badge ${poem.form}">${poem.form === "nazm" ? "Nazm" : "Sher"}</span>
                <span class="poem-date">${escapeHtml(poem.displayDate)}</span>
              </div>
              <a href="#/poem/${poem.id}" class="poem-card-title ${hiClass}">${escapeHtml(title)}</a>
              <p class="poem-excerpt ${hiClass}">${escapeHtml(excerpt)}</p>
              <div class="poem-card-footer">
                <a href="#/poet/${author.id}" class="card-author-link">
                  <span class="mini-dot" style="background:${author.accent}">${escapeHtml(author.initials)}</span>
                  <span>${escapeHtml(author.name)}</span>
                </a>
                <div class="card-actions">
                  <a href="#/poem/${poem.id}" class="read-link">Read →</a>
                </div>
              </div>
            </article>
          `;
        })
        .join("")
    : `<div class="empty-state" style="grid-column: 1 / -1">No poems matched "<strong>${escapeHtml(state.search)}</strong>". Try clearing your search.</div>`;

  appEl.innerHTML = `
    <div class="container">
      ${
        featured && featuredAuthor
          ? `
        <section class="hero-banner">
          <div class="hero-kicker">Sher-e-Khas · Featured Couplet</div>
          <blockquote class="hero-quote ${hiClass}">${escapeHtml(featuredLines)}</blockquote>
          <div class="hero-footer">
            <div class="hero-author">
              — <a href="#/poet/${featuredAuthor.id}">${escapeHtml(featuredAuthor.name)}</a>
            </div>
            <a href="#/poem/${featured.id}" class="hero-cta">Read Full Nazm →</a>
          </div>
        </section>`
          : ""
      }

      <section aria-labelledby="poets-heading">
        <div class="section-head">
          <div>
            <h2 id="poets-heading" class="section-title">Poets of Kabila</h2>
            <p class="section-sub">Open any poet’s playlist to browse only their works</p>
          </div>
          <a href="#/poets" class="section-link">View All Poets →</a>
        </div>
        <div class="poets-strip">${poetsStripHtml}</div>
      </section>

      <section aria-labelledby="feed-heading">
        <div class="section-head">
          <div>
            <h2 id="feed-heading" class="section-title">Poetry Feed</h2>
            <p class="section-sub">Showing ${poems.length} of ${state.poems.length} works in ${isHi ? "Devanagari (हिन्दी)" : "English (Romanized)"}</p>
          </div>
          <a href="#/studio" class="btn-outline">+ Add Kavita</a>
        </div>

        <div class="filter-bar">
          <div class="filter-pills" role="tablist" aria-label="Filter by poetry form">
            <button type="button" class="pill-btn ${state.formFilter === "all" ? "active" : ""}" data-form="all">All (${state.poems.length})</button>
            <button type="button" class="pill-btn ${state.formFilter === "nazm" ? "active" : ""}" data-form="nazm">Nazm (${nazmCount})</button>
            <button type="button" class="pill-btn ${state.formFilter === "sher" ? "active" : ""}" data-form="sher">Sher (${sherCount})</button>
          </div>

          <select id="feedSort" class="sort-select" aria-label="Sort works">
            <option value="latest" ${state.sort === "latest" ? "selected" : ""}>Latest First</option>
            <option value="oldest" ${state.sort === "oldest" ? "selected" : ""}>Chronological</option>
          </select>
        </div>

        <div class="feed-grid">${cardsHtml}</div>
      </section>
    </div>
  `;

  appEl.querySelectorAll(".pill-btn[data-form]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.formFilter = btn.dataset.form;
      render();
    });
  });

  const sortEl = document.getElementById("feedSort");
  if (sortEl) {
    sortEl.addEventListener("change", (e) => {
      state.sort = e.target.value;
      render();
    });
  }
}

function renderPoetsDirectory() {
  const activeAuthors = state.authors.filter((a) => !a.isRedacted);
  const redactedAuthors = state.authors.filter((a) => a.isRedacted);

  const cards = activeAuthors
    .map((author) => {
      const works = getPoemsByAuthor(author.id);
      const nazmCount = works.filter((w) => w.form === "nazm").length;
      const sherCount = works.filter((w) => w.form === "sher").length;
      return `
      <article class="poet-profile-card">
        <span class="poet-avatar poet-avatar-lg" style="background:${author.accent}">${escapeHtml(author.initials)}</span>
        <h2 class="poet-profile-name">${escapeHtml(author.name)}</h2>
        <span class="poet-pen">${escapeHtml(author.penName)}</span>
        <p class="poet-profile-tagline">${escapeHtml(author.tagline)}</p>
        <div class="poet-stats">
          <div><strong>${works.length}</strong> Total</div>
          <div><strong>${nazmCount}</strong> Nazms</div>
          <div><strong>${sherCount}</strong> Shers</div>
        </div>
        <a href="#/poet/${author.id}" class="btn-primary">Open Dossier &amp; Playlist →</a>
      </article>
    `;
    })
    .join("");

  const redactedCards = redactedAuthors
    .map(
      (author) => `
      <article class="poet-profile-card redacted-card">
        <span class="redacted-stamp">REDACTED</span>
        <span class="poet-avatar poet-avatar-lg" style="background:${author.accent}; filter:grayscale(0.35);">${escapeHtml(author.initials)}</span>
        <h2 class="poet-profile-name">${escapeHtml(author.name)}</h2>
        <span class="poet-pen redacted-pen">${escapeHtml(author.penName)}</span>
        <p class="poet-profile-tagline">${escapeHtml(author.tagline)}</p>
        <a href="#/poet/${author.id}" class="btn-outline">Open Redacted File →</a>
      </article>
    `
    )
    .join("");

  appEl.innerHTML = `
    <div class="container">
      <div class="back-row">
        <a href="#/" class="back-link">← Back to Feed</a>
      </div>
      <div class="section-head" style="margin-bottom: 24px">
        <div>
          <h1 class="section-title" style="font-size: 2.1rem">Poets &amp; Members</h1>
          <p class="section-sub">All ${activeAuthors.length} active members with Kabila lore dossiers &amp; playlists</p>
        </div>
      </div>
      <div class="poets-grid">${cards}</div>

      ${
        redactedAuthors.length
          ? `
        <section class="redacted-section" aria-labelledby="redacted-heading">
          <div class="section-head" style="margin-bottom: 20px">
            <div>
              <h2 id="redacted-heading" class="section-title">Kabila Redacted Members</h2>
              <p class="section-sub">Classified legacy members from the Kabila(dev) era</p>
            </div>
            <span class="redacted-pill">CLASSIFIED // ARCHIVE</span>
          </div>
          <div class="poets-grid">${redactedCards}</div>
        </section>
      `
          : ""
      }
    </div>
  `;
}

function renderAuthorPlaylist(authorId) {
  if (state.loading) {
    appEl.innerHTML = `<div class="container"><div class="empty-state">Loading playlist…</div></div>`;
    return;
  }
  const author = getAuthorById(authorId);
  if (!author) {
    window.location.hash = "#/poets";
    return;
  }

  const allAuthorWorks = getPoemsByAuthor(author.id);
  const nazmCount = allAuthorWorks.filter((p) => p.form === "nazm").length;
  const sherCount = allAuthorWorks.filter((p) => p.form === "sher").length;
  const filtered = allAuthorWorks.filter((p) =>
    state.authorFilterForm === "all" ? true : p.form === state.authorFilterForm
  );

  const isHi = state.script === "hi";
  const hiClass = isHi ? "is-hi" : "";

  const rowsHtml = filtered
    .map((poem, index) => {
      const title = getPoemTitle(poem);
      const firstLine =
        getPoemText(poem)
          .split("\n")
          .find((l) => l.trim().length > 0) || "";
      return `
        <a href="#/poem/${poem.id}?playlist=${author.id}" class="playlist-item">
          <span class="playlist-index">${String(index + 1).padStart(2, "0")}</span>
          <div>
            <h3 class="playlist-item-title ${hiClass}">${escapeHtml(title)}</h3>
            <p class="playlist-item-preview ${hiClass}">${escapeHtml(firstLine)}</p>
          </div>
          <div class="playlist-item-meta">
            <span class="form-badge ${poem.form}">${poem.form === "nazm" ? "Nazm" : "Sher"}</span>
            <span class="poem-date">${escapeHtml(poem.displayDate)}</span>
          </div>
        </a>
      `;
    })
    .join("");

  const bioParagraphs = String(author.bio || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  appEl.innerHTML = `
    <div class="container">
      <div class="back-row">
        <a href="#/poets" class="back-link">← All Poets</a>
      </div>

      <section class="playlist-header ${author.isRedacted ? "redacted-card" : ""}">
        <div class="playlist-header-left">
          <span class="poet-avatar poet-avatar-lg" style="background:${author.accent}">${escapeHtml(author.initials)}</span>
          <div>
            <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
              <h1 class="playlist-title">${escapeHtml(author.name)}</h1>
              <span class="poet-pen">${escapeHtml(author.penName)}</span>
              ${author.isRedacted ? `<span class="redacted-pill">KABILA REDACTED MEMBER</span>` : ""}
            </div>
            <p class="playlist-bio">${escapeHtml(author.tagline)}</p>
          </div>
        </div>
        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          ${
            state.currentAuthor && state.currentAuthor.id === author.id
              ? `<a href="#/studio" class="btn-outline">Manage in Studio</a>`
              : ""
          }
          ${
            allAuthorWorks.length
              ? `<a href="#/poem/${allAuthorWorks[0].id}?playlist=${author.id}" class="btn-primary">Start Reading Playlist →</a>`
              : ""
          }
        </div>
      </section>

      ${
        bioParagraphs.length
          ? `
        <section class="dossier-card ${author.isRedacted ? "dossier-redacted" : ""}" aria-label="Kabila Dossier">
          <div class="dossier-kicker">${author.isRedacted ? "Classified Archive · Redacted Dossier" : "Kabila Dossier · Lore &amp; Satire"}</div>
          <div class="dossier-body">
            ${bioParagraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("")}
          </div>
        </section>
      `
          : ""
      }

      ${
        allAuthorWorks.length
          ? `
        <div class="filter-bar">
          <div class="filter-pills">
            <button type="button" class="pill-btn ${state.authorFilterForm === "all" ? "active" : ""}" data-aform="all">All Works (${allAuthorWorks.length})</button>
            <button type="button" class="pill-btn ${state.authorFilterForm === "nazm" ? "active" : ""}" data-aform="nazm">Nazm (${nazmCount})</button>
            ${
              sherCount > 0
                ? `<button type="button" class="pill-btn ${state.authorFilterForm === "sher" ? "active" : ""}" data-aform="sher">Sher (${sherCount})</button>`
                : ""
            }
          </div>
          <span class="poem-date">Playlist · ${filtered.length} item${filtered.length === 1 ? "" : "s"}</span>
        </div>

        <div class="playlist-list">${rowsHtml}</div>
      `
          : `<div class="empty-state">${
              author.isRedacted
                ? "Redacted from active Kabila roster — immortalized across legacy Dev lore."
                : "No poems published under this author yet. Sign in to Poet Studio to publish the first one."
            }</div>`
      }
    </div>
  `;

  appEl.querySelectorAll(".pill-btn[data-aform]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.authorFilterForm = btn.dataset.aform;
      render();
    });
  });
}

function renderPoemReader(poemId, params) {
  if (state.loading) {
    appEl.innerHTML = `<div class="container"><div class="empty-state">Loading poem…</div></div>`;
    return;
  }
  const poem = state.poems.find((p) => p.id === poemId);
  if (!poem) {
    window.location.hash = "#/";
    return;
  }

  const author = getAuthorById(poem.authorId) || {
    id: poem.authorId,
    name: poem.author,
    penName: "",
  };
  const playlistAuthorId = params.get("playlist");
  const contextList = playlistAuthorId
    ? getPoemsByAuthor(playlistAuthorId)
    : state.poems;
  const currentIdx = contextList.findIndex((p) => p.id === poem.id);
  const prevPoem = currentIdx > 0 ? contextList[currentIdx - 1] : null;
  const nextPoem =
    currentIdx >= 0 && currentIdx < contextList.length - 1
      ? contextList[currentIdx + 1]
      : null;
  const querySuffix = playlistAuthorId ? `?playlist=${playlistAuthorId}` : "";

  const isHi = state.script === "hi";
  const hiClass = isHi ? "is-hi" : "";
  const title = getPoemTitle(poem);
  const body = getPoemText(poem);
  const canEdit =
    state.currentAuthor && state.currentAuthor.id === poem.authorId;

  const moreByAuthor = getPoemsByAuthor(author.id)
    .filter((p) => p.id !== poem.id)
    .slice(0, 4);

  appEl.innerHTML = `
    <div class="container">
      <div class="reader-wrap">
        <div class="back-row">
          ${
            playlistAuthorId
              ? `<a href="#/poet/${playlistAuthorId}" class="back-link">← Back to ${escapeHtml(author.name)}’s Playlist</a>`
              : `<a href="#/" class="back-link">← Back to Feed</a>`
          }
        </div>

        <article class="reader-card">
          <div class="reader-topbar">
            <div style="display:flex; align-items:center; gap:8px;">
              <span class="form-badge ${poem.form}">${poem.form === "nazm" ? "Nazm" : "Sher"}</span>
              <span class="poem-date">${escapeHtml(poem.displayDate)}</span>
            </div>

            <div class="reader-script-toggle">
              <span class="reader-script-label">Script</span>
              <div class="script-switch" role="group" aria-label="Toggle poem script">
                <button type="button" class="script-btn ${state.script === "en" ? "active" : ""}" data-inline-script="en">English</button>
                <button type="button" class="script-btn ${state.script === "hi" ? "active" : ""}" data-inline-script="hi">हिन्दी</button>
              </div>
            </div>
          </div>

          <header class="reader-header">
            <h1 class="reader-title ${hiClass}">${escapeHtml(title)}</h1>
            <div class="reader-byline">
              <span>By</span>
              <a href="#/poet/${author.id}">${escapeHtml(author.name)}</a>
              ${author.penName ? `<span class="poet-pen">${escapeHtml(author.penName)}</span>` : ""}
            </div>
          </header>

          <div class="ornament-divider" aria-hidden="true">✦</div>

          <div class="reader-body ${hiClass}">${escapeHtml(body)}</div>

          <div class="reader-actions">
            <button type="button" class="btn-outline" id="copyPoemBtn">Copy ${isHi ? "Hindi" : "English"} Text</button>
            <button type="button" class="btn-outline" id="sharePoemBtn">Copy Link</button>
            <a href="#/poet/${author.id}" class="btn-outline">View ${escapeHtml(author.name)}’s Playlist</a>
            ${
              canEdit
                ? `<a href="#/studio?edit=${encodeURIComponent(poem.id)}" class="btn-primary">Edit Poem</a>`
                : ""
            }
          </div>
        </article>

        <nav class="reader-nav" aria-label="Poem navigation">
          ${
            prevPoem
              ? `<a href="#/poem/${prevPoem.id}${querySuffix}" class="reader-nav-btn prev">
                  <span class="reader-nav-kicker">← Previous</span>
                  <span class="reader-nav-title ${hiClass}">${escapeHtml(getPoemTitle(prevPoem))}</span>
                </a>`
              : `<div></div>`
          }
          ${
            nextPoem
              ? `<a href="#/poem/${nextPoem.id}${querySuffix}" class="reader-nav-btn next">
                  <span class="reader-nav-kicker">Next →</span>
                  <span class="reader-nav-title ${hiClass}">${escapeHtml(getPoemTitle(nextPoem))}</span>
                </a>`
              : `<div></div>`
          }
        </nav>

        ${
          moreByAuthor.length
            ? `
            <section class="more-by-author">
              <div class="section-head">
                <h2 class="section-title" style="font-size:1.45rem">More by ${escapeHtml(author.name)}</h2>
                <a href="#/poet/${author.id}" class="section-link">Full Playlist →</a>
              </div>
              <div class="playlist-list">
                ${moreByAuthor
                  .map(
                    (p, idx) => `
                    <a href="#/poem/${p.id}?playlist=${author.id}" class="playlist-item">
                      <span class="playlist-index">${String(idx + 1).padStart(2, "0")}</span>
                      <div>
                        <h3 class="playlist-item-title ${hiClass}">${escapeHtml(getPoemTitle(p))}</h3>
                      </div>
                      <div class="playlist-item-meta">
                        <span class="form-badge ${p.form}">${p.form === "nazm" ? "Nazm" : "Sher"}</span>
                      </div>
                    </a>
                  `
                  )
                  .join("")}
              </div>
            </section>
          `
            : ""
        }
      </div>
    </div>
  `;

  appEl.querySelectorAll("[data-inline-script]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setScript(btn.dataset.inlineScript);
    });
  });

  document.getElementById("copyPoemBtn")?.addEventListener("click", async () => {
    const payload = `${title}\n— ${author.name}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(payload);
      showToast("Poem copied to clipboard");
    } catch {
      showToast("Could not copy automatically");
    }
  });

  document.getElementById("sharePoemBtn")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Link copied to clipboard");
    } catch {
      showToast("Could not copy link");
    }
  });
}

function renderStudio(params) {
  if (!state.currentAuthor) {
    appEl.innerHTML = `
      <div class="container">
        <div class="back-row">
          <a href="#/" class="back-link">← Back to Feed</a>
        </div>

        <section class="auth-card">
          <div class="auth-card-head">
            <h1 class="auth-card-title">Poet Studio</h1>
            <p class="auth-card-sub">Sign in with your author username &amp; password to publish or edit your poems on Rephta.</p>
          </div>

          ${
            !state.dbConfigured
              ? `<div class="form-notice">Supabase backend is not connected yet. Add <code>SUPABASE_URL</code> and <code>SUPABASE_SERVICE_ROLE_KEY</code> in Vercel to enable live login &amp; publishing.</div>`
              : ""
          }

          <div id="loginError" class="form-error" style="display:none"></div>

          <form id="loginForm">
            <div class="form-field">
              <label class="form-label" for="loginUsername">Username</label>
              <input class="form-input" id="loginUsername" name="username" type="text" autocomplete="username" placeholder="Enter your username" required />
            </div>

            <div class="form-field">
              <label class="form-label" for="loginPassword">Password</label>
              <input class="form-input" id="loginPassword" name="password" type="password" autocomplete="current-password" placeholder="Enter your password" required />
            </div>

            <button type="submit" id="loginSubmitBtn" class="btn-primary" style="width:100%; padding:11px 18px; margin-top:6px;">
              Sign In to Studio
            </button>
          </form>
        </section>
      </div>
    `;

    const loginForm = document.getElementById("loginForm");
    const loginErr = document.getElementById("loginError");
    const submitBtn = document.getElementById("loginSubmitBtn");

    loginForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      loginErr.style.display = "none";
      submitBtn.disabled = true;
      submitBtn.textContent = "Signing in…";

      const username = document.getElementById("loginUsername").value.trim();
      const password = document.getElementById("loginPassword").value;

      try {
        const res = await fetch("/api/auth", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Sign-in failed");
        }

        state.authToken = data.token;
        state.currentAuthor = data.author;
        localStorage.setItem(TOKEN_STORAGE_KEY, data.token);
        showToast(`Welcome back, ${data.author.penName}!`);
        render();
      } catch (err) {
        loginErr.textContent = err.message;
        loginErr.style.display = "block";
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In to Studio";
      }
    });
    return;
  }

  const author = state.currentAuthor;
  const editParam = params.get("edit");
  if (editParam) {
    const candidate = state.poems.find(
      (p) => p.id === editParam && p.authorId === author.id
    );
    if (candidate) {
      state.editingPoemId = candidate.id;
    }
  }

  const editingPoem = state.editingPoemId
    ? state.poems.find(
        (p) => p.id === state.editingPoemId && p.authorId === author.id
      )
    : null;

  const todayIso = new Date().toISOString().slice(0, 10);
  const myWorks = getPoemsByAuthor(author.id);
  const isHi = state.script === "hi";
  const hiClass = isHi ? "is-hi" : "";

  appEl.innerHTML = `
    <div class="container">
      <div class="back-row">
        <a href="#/" class="back-link">← Back to Feed</a>
      </div>

      <section class="studio-header">
        <div class="studio-user">
          <span class="poet-avatar" style="background:${author.accent}">${escapeHtml(author.initials)}</span>
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong style="font-size:1.05rem; color:var(--indigo)">${escapeHtml(author.name)}</strong>
              <span class="poet-pen">${escapeHtml(author.penName)}</span>
            </div>
            <div class="poem-date">@${escapeHtml(author.username || author.penName.toLowerCase())} · ${myWorks.length} published works</div>
          </div>
        </div>

        <div class="studio-actions">
          ${
            editingPoem
              ? `<button type="button" class="btn-outline" id="newPoemBtn">+ New Kavita</button>`
              : ""
          }
          <a href="#/poet/${author.id}" class="btn-outline">View My Playlist</a>
          <button type="button" class="btn-outline" id="signOutBtn">Sign Out</button>
        </div>
      </section>

      <section class="editor-card">
        <div class="section-head" style="margin-bottom:18px;">
          <div>
            <h1 class="section-title" style="font-size:1.65rem;">${editingPoem ? "Edit Kavita" : "Publish New Kavita"}</h1>
            <p class="section-sub">${editingPoem ? `Editing "${escapeHtml(editingPoem.titleEn)}"` : "Write in English (Romanized) and optionally add Devanagari script for the Hindi toggle."}</p>
          </div>
        </div>

        <div id="editorError" class="form-error" style="display:none"></div>

        <form id="poemEditorForm">
          <div class="editor-meta-row">
            <div class="form-field">
              <label class="form-label" for="poemFormType">Form</label>
              <select class="form-select" id="poemFormType" name="form">
                <option value="nazm" ${(!editingPoem || editingPoem.form === "nazm") ? "selected" : ""}>Nazm (Full Poem)</option>
                <option value="sher" ${editingPoem?.form === "sher" ? "selected" : ""}>Sher (Couplet / Short Verse)</option>
              </select>
            </div>

            <div class="form-field">
              <label class="form-label" for="poemDate">Date</label>
              <input class="form-input" id="poemDate" name="date" type="date" value="${escapeHtml(editingPoem ? editingPoem.date : todayIso)}" required />
            </div>
          </div>

          <div class="editor-columns">
            <div>
              <div class="form-field">
                <label class="form-label" for="poemTitleEn">Title (English / Romanized) *</label>
                <input class="form-input" id="poemTitleEn" name="titleEn" type="text" placeholder="Enter poem title in English letters" value="${escapeHtml(editingPoem ? editingPoem.titleEn : "")}" required />
              </div>

              <div class="form-field">
                <label class="form-label" for="poemBodyEn">Poem Text (English / Romanized) *</label>
                <textarea class="form-textarea" id="poemBodyEn" name="en" placeholder="Write or paste your verses in English letters…" required>${escapeHtml(editingPoem ? editingPoem.en : "")}</textarea>
              </div>
            </div>

            <div>
              <div class="form-field">
                <label class="form-label" for="poemTitleHi">Title (हिन्दी / Devanagari — optional)</label>
                <input class="form-input is-hi" id="poemTitleHi" name="titleHi" type="text" placeholder="शीर्षक देवनागरी में (खाली छोड़ने पर English इस्तेमाल होगा)" value="${escapeHtml(editingPoem ? editingPoem.titleHi : "")}" />
              </div>

              <div class="form-field">
                <label class="form-label" for="poemBodyHi">Poem Text (हिन्दी / Devanagari — optional)</label>
                <textarea class="form-textarea is-hi" id="poemBodyHi" name="hi" placeholder="अपनी कविता देवनागरी में लिखें या पेस्ट करें…">${escapeHtml(editingPoem ? editingPoem.hi : "")}</textarea>
              </div>
            </div>
          </div>

          <div class="editor-footer">
            <div>
              ${
                editingPoem
                  ? `<button type="button" class="btn-danger" id="deleteEditingBtn">Delete Kavita</button>`
                  : `<span class="poem-date">Published immediately under <strong>${escapeHtml(author.name)}</strong></span>`
              }
            </div>
            <div style="display:flex; gap:10px; align-items:center;">
              ${
                editingPoem
                  ? `<button type="button" class="btn-outline" id="cancelEditBtn">Cancel</button>`
                  : ""
              }
              <button type="submit" id="savePoemBtn" class="btn-primary">
                ${editingPoem ? "Save Changes" : "Publish to Rephta"}
              </button>
            </div>
          </div>
        </form>
      </section>

      <section>
        <div class="section-head">
          <div>
            <h2 class="section-title" style="font-size:1.5rem;">Your Published Works (${myWorks.length})</h2>
            <p class="section-sub">Select any work to edit or delete</p>
          </div>
        </div>

        <div class="playlist-list">
          ${myWorks
            .map(
              (poem, idx) => `
            <div class="studio-work-row">
              <span class="playlist-index">${String(idx + 1).padStart(2, "0")}</span>
              <div>
                <div class="playlist-item-title ${hiClass}" style="margin-bottom:2px;">${escapeHtml(getPoemTitle(poem))}</div>
                <div class="poem-date">${poem.form === "nazm" ? "Nazm" : "Sher"} · ${escapeHtml(poem.displayDate)}</div>
              </div>
              <div class="studio-row-actions">
                <a href="#/poem/${poem.id}?playlist=${author.id}" class="btn-outline">View</a>
                <button type="button" class="btn-outline" data-edit-id="${escapeHtml(poem.id)}">Edit</button>
                <button type="button" class="btn-danger" data-delete-id="${escapeHtml(poem.id)}">Delete</button>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      </section>
    </div>
  `;

  document.getElementById("signOutBtn")?.addEventListener("click", () => {
    state.authToken = "";
    state.currentAuthor = null;
    state.editingPoemId = null;
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    showToast("Signed out");
    render();
  });

  const resetEditor = () => {
    state.editingPoemId = null;
    window.location.hash = "#/studio";
    render();
  };

  document.getElementById("newPoemBtn")?.addEventListener("click", resetEditor);
  document.getElementById("cancelEditBtn")?.addEventListener("click", resetEditor);

  async function handleDelete(poemId) {
    const target = state.poems.find((p) => p.id === poemId);
    const label = target ? target.titleEn : "this poem";
    if (!window.confirm(`Delete "${label}" permanently?`)) return;

    try {
      const res = await fetch(`/api/poems?id=${encodeURIComponent(poemId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${state.authToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Delete failed");

      state.poems = state.poems.filter((p) => p.id !== poemId);
      if (state.editingPoemId === poemId) {
        state.editingPoemId = null;
      }
      showToast("Kavita deleted");
      window.location.hash = "#/studio";
      render();
    } catch (err) {
      showToast(err.message);
    }
  }

  document.getElementById("deleteEditingBtn")?.addEventListener("click", () => {
    if (editingPoem) handleDelete(editingPoem.id);
  });

  appEl.querySelectorAll("[data-edit-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.editingPoemId = btn.dataset.editId;
      window.location.hash = `#/studio?edit=${encodeURIComponent(btn.dataset.editId)}`;
      window.scrollTo({ top: 0, behavior: "smooth" });
      render();
    });
  });

  appEl.querySelectorAll("[data-delete-id]").forEach((btn) => {
    btn.addEventListener("click", () => handleDelete(btn.dataset.deleteId));
  });

  const editorForm = document.getElementById("poemEditorForm");
  const editorErr = document.getElementById("editorError");
  const saveBtn = document.getElementById("savePoemBtn");

  editorForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    editorErr.style.display = "none";
    saveBtn.disabled = true;
    saveBtn.textContent = editingPoem ? "Saving…" : "Publishing…";

    const payload = {
      id: editingPoem ? editingPoem.id : undefined,
      form: document.getElementById("poemFormType").value,
      date: document.getElementById("poemDate").value,
      titleEn: document.getElementById("poemTitleEn").value.trim(),
      titleHi: document.getElementById("poemTitleHi").value.trim(),
      en: document.getElementById("poemBodyEn").value.trim(),
      hi: document.getElementById("poemBodyHi").value.trim(),
    };

    try {
      const res = await fetch("/api/poems", {
        method: editingPoem ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${state.authToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save poem");

      const saved = data.poem;
      if (editingPoem) {
        state.poems = state.poems.map((p) => (p.id === saved.id ? saved : p));
        showToast("Changes saved!");
      } else {
        state.poems = [saved, ...state.poems];
        showToast("Kavita published live!");
      }

      state.editingPoemId = null;
      window.location.hash = `#/poem/${saved.id}`;
    } catch (err) {
      editorErr.textContent = err.message;
      editorErr.style.display = "block";
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = editingPoem ? "Save Changes" : "Publish to Rephta";
    }
  });
}

function renderWrapped() {
  const w = state.museum.wrapped;
  if (!state.museum.loaded || !w) {
    appEl.innerHTML = `<div class="container"><div class="empty-state">Loading Kabila Wrapped (2023–2026)…</div></div>`;
    return;
  }

  const membersSorted = Object.entries(w.perMember || {}).sort(
    (a, b) => b[1].total - a[1].total
  );
  const maxMsgs = membersSorted[0]?.[1]?.total || 1;

  const memberBarsHtml = membersSorted
    .map(([aid, st]) => {
      const a = getAuthorById(aid) || { name: aid, penName: "", accent: "#1E3A5F", initials: "??" };
      const pct = Math.max(4, Math.round((st.total / maxMsgs) * 100));
      return `
        <div class="member-bar-row">
          <a href="#/poet/${aid}" class="card-author-link">
            <span class="mini-dot" style="background:${a.accent}">${escapeHtml(a.initials)}</span>
            <span><strong>${escapeHtml(a.name)}</strong> <span class="poem-date">(${escapeHtml(a.penName)})</span></span>
          </a>
          <div>
            <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background:${a.accent}"></div></div>
            <div class="poem-date" style="margin-top:4px;">Dev: ${st.dev.toLocaleString()} · Staging: ${st.staging.toLocaleString()} · Avg ${st.avg_words} w/msg · ${st.edited} edits · ${st.late_night_pct}% after midnight</div>
          </div>
          <div style="text-align:right; font-weight:700; color:var(--indigo);">${st.total.toLocaleString()}</div>
        </div>
      `;
    })
    .join("");

  const monthly = w.monthly || [];
  const maxMo = Math.max(...monthly.map((m) => m.count), 1);
  const barW = 16;
  const gap = 5;
  const svgW = Math.max(600, monthly.length * (barW + gap) + 20);
  const svgH = 150;
  const chartBars = monthly
    .map((mo, i) => {
      const h = Math.max(3, Math.round((mo.count / maxMo) * 112));
      const x = 10 + i * (barW + gap);
      const y = 122 - h;
      const isPeak = mo.count >= 2000;
      const label = mo.month.endsWith("-01") || i === 0 || i === monthly.length - 1 ? mo.month.slice(2) : "";
      return `
        <g>
          <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="3" fill="${isPeak ? "#B88A44" : "#192A4A"}" opacity="${isPeak ? "1" : "0.82"}">
            <title>${mo.month}: ${mo.count.toLocaleString()} messages</title>
          </rect>
          ${label ? `<text x="${x + barW / 2}" y="142" text-anchor="middle" font-size="9" fill="#666057">${label}</text>` : ""}
        </g>
      `;
    })
    .join("");

  appEl.innerHTML = `
    <div class="container">
      <section class="museum-hero">
        <div class="hero-kicker">Kabila Wrapped · ${escapeHtml(w.period)}</div>
        <h1 class="museum-hero-title">3.5 Years of Unfiltered Chaos</h1>
        <p class="museum-hero-sub">Every message, late-night war, stealth edit, and obsession mined across Kabila(dev) and Kabila Staging.</p>
      </section>

      <section class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-value">${w.totals.allMessages.toLocaleString()}</div>
          <div class="kpi-label">Total Messages</div>
          <div class="kpi-note">${w.totals.devMessages.toLocaleString()} Dev · ${w.totals.stagingMessages.toLocaleString()} Staging</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-value">${w.busiestDay.count}</div>
          <div class="kpi-label">Busiest Single Day</div>
          <div class="kpi-note">${escapeHtml(w.busiestDay.displayDate)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-value">${w.busiestMonth.count.toLocaleString()}</div>
          <div class="kpi-label">Busiest Month</div>
          <div class="kpi-note">${escapeHtml(w.busiestMonth.displayMonth)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-value">${w.totals.activeDays.toLocaleString()}</div>
          <div class="kpi-label">Active Days</div>
          <div class="kpi-note">${state.poems.length} archived poems &amp; shers</div>
        </div>
      </section>

      <section class="wrapped-panel">
        <div class="section-head">
          <div>
            <h2 class="section-title" style="font-size:1.55rem">Message Leaderboard</h2>
            <p class="section-sub">Total messages, Dev vs. Staging split, stealth edits &amp; midnight ratio</p>
          </div>
        </div>
        ${memberBarsHtml}
      </section>

      <section class="wrapped-panel">
        <div class="section-head">
          <div>
            <h2 class="section-title" style="font-size:1.55rem">Activity Timeline (2023–2026)</h2>
            <p class="section-sub">Gold peaks mark 2,000+ message months (Jul ’25 OA Marathon &amp; Apr ’26 Meta AI Saga)</p>
          </div>
        </div>
        <div class="chart-scroll">
          <svg width="${svgW}" height="${svgH}" viewBox="0 0 ${svgW} ${svgH}" role="img" aria-label="Monthly message volume chart">
            ${chartBars}
          </svg>
        </div>
      </section>

      <section>
        <div class="section-head">
          <div>
            <h2 class="section-title" style="font-size:1.65rem">Official Kabila Superlative Awards</h2>
            <p class="section-sub">Backed by cold, hard WhatsApp forensics</p>
          </div>
        </div>
        <div class="awards-grid">
          ${(w.awards || [])
            .map(
              (aw) => `
            <article class="award-card">
              <div class="award-title">✦ ${escapeHtml(aw.title)}</div>
              <a href="#/poet/${aw.winnerId}" class="award-winner">${escapeHtml(aw.winner)}</a>
              <div><span class="award-stat">${escapeHtml(aw.stat)}</span></div>
              <p class="award-blurb">${escapeHtml(aw.blurb)}</p>
            </article>
          `
            )
            .join("")}
        </div>
      </section>

      <section class="wrapped-panel">
        <div class="section-head">
          <div>
            <h2 class="section-title" style="font-size:1.55rem">Top 6 Busiest Days in History</h2>
            <p class="section-sub">Days when nobody got any work done</p>
          </div>
        </div>
        <div class="top-days-grid">
          ${(w.topDays || [])
            .map(
              (d) => `
            <div class="top-day-item">
              <div>
                <strong style="color:var(--indigo)">${escapeHtml(d.date)}</strong>
                <div class="poem-date">${escapeHtml(d.label)}</div>
              </div>
              <span class="award-stat" style="margin:0">${d.count} msgs</span>
            </div>
          `
            )
            .join("")}
        </div>
      </section>
    </div>
  `;
}

function renderQuotes() {
  if (!state.museum.loaded) {
    appEl.innerHTML = `<div class="container"><div class="empty-state">Loading Hall of Fame quotes…</div></div>`;
    return;
  }

  const allQuotes = state.museum.quotes || [];
  const categories = ["All", ...Array.from(new Set(allQuotes.map((q) => q.category)))];
  const filtered = allQuotes.filter((q) => {
    if (state.quoteCategory !== "All" && q.category !== state.quoteCategory) return false;
    if (state.quoteAuthor !== "all" && q.author_id !== state.quoteAuthor) return false;
    return true;
  });

  const activeAuthors = state.authors.filter((a) => !a.isRedacted);

  appEl.innerHTML = `
    <div class="container">
      <section class="museum-hero">
        <div class="hero-kicker">Hall of Fame · Iconic Dialogues</div>
        <h1 class="museum-hero-title">Quotes &amp; Out-of-Context Wall</h1>
        <p class="museum-hero-sub">The funniest comebacks, philosophical monologues, and savage one-liners mined from 41,664 messages.</p>
      </section>

      ${
        state.currentAuthor
          ? `
        <details class="wrapped-panel" style="padding:18px 22px;">
          <summary style="cursor:pointer; font-weight:700; color:var(--indigo);">+ Pin a New Iconic Quote to the Hall of Fame</summary>
          <form id="addQuoteForm" style="margin-top:16px;">
            <div class="editor-meta-row">
              <div class="form-field">
                <label class="form-label" for="qAuthor">Who Said It</label>
                <select class="form-select" id="qAuthor">
                  ${activeAuthors.map((a) => `<option value="${a.id}" ${a.id === state.currentAuthor.id ? "selected" : ""}>${escapeHtml(a.name)} (${escapeHtml(a.penName)})</option>`).join("")}
                </select>
              </div>
              <div class="form-field">
                <label class="form-label" for="qCategory">Category</label>
                <select class="form-select" id="qCategory">
                  <option>Savage</option>
                  <option>Philosophy</option>
                  <option>Lore</option>
                  <option>Career</option>
                  <option>Out of Context</option>
                </select>
              </div>
            </div>
            <div class="form-field">
              <label class="form-label" for="qText">Quote *</label>
              <textarea class="form-textarea" id="qText" style="min-height:90px" placeholder="Paste the legendary quote…" required></textarea>
            </div>
            <div class="form-field">
              <label class="form-label" for="qContext">Context (optional)</label>
              <input class="form-input" id="qContext" type="text" placeholder="What was happening when this was dropped?" />
            </div>
            <button type="submit" class="btn-primary">Pin to Hall of Fame</button>
          </form>
        </details>
      `
          : ""
      }

      <div class="filter-bar">
        <div class="filter-pills">
          ${categories
            .map(
              (cat) =>
                `<button type="button" class="pill-btn ${state.quoteCategory === cat ? "active" : ""}" data-qcat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
            )
            .join("")}
        </div>
        <select id="quoteAuthorFilter" class="sort-select" aria-label="Filter quotes by member">
          <option value="all">All Members (${allQuotes.length})</option>
          ${activeAuthors
            .map(
              (a) =>
                `<option value="${a.id}" ${state.quoteAuthor === a.id ? "selected" : ""}>${escapeHtml(a.name)}</option>`
            )
            .join("")}
        </select>
      </div>

      <div class="quotes-grid">
        ${filtered
          .map((q) => {
            const a = getAuthorById(q.author_id) || {
              id: q.author_id,
              name: q.author,
              initials: q.author.slice(0, 2).toUpperCase(),
              accent: "#1E3A5F",
            };
            return `
            <article class="quote-card">
              <div class="poem-card-top">
                <span class="form-badge">${escapeHtml(q.category)}</span>
                <span class="poem-date">${escapeHtml(q.display_date)} · ${escapeHtml(q.chat_source)}</span>
              </div>
              <blockquote class="quote-text">“${escapeHtml(q.quote)}”</blockquote>
              ${q.context ? `<p class="quote-context">${escapeHtml(q.context)}</p>` : ""}
              <div class="poem-card-footer">
                <a href="#/poet/${a.id}" class="card-author-link">
                  <span class="mini-dot" style="background:${a.accent}">${escapeHtml(a.initials)}</span>
                  <span>${escapeHtml(a.name)}</span>
                </a>
                <button type="button" class="wah-btn" data-wah-id="${escapeHtml(q.id)}">👏 Wah · <span>${q.wah_count || 0}</span></button>
              </div>
            </article>
          `;
          })
          .join("")}
      </div>
    </div>
  `;

  appEl.querySelectorAll("[data-qcat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.quoteCategory = btn.dataset.qcat;
      render();
    });
  });

  document.getElementById("quoteAuthorFilter")?.addEventListener("change", (e) => {
    state.quoteAuthor = e.target.value;
    render();
  });

  appEl.querySelectorAll("[data-wah-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const qid = btn.dataset.wahId;
      btn.disabled = true;
      try {
        const res = await fetch("/api/museum", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "wah", quoteId: qid }),
        });
        if (res.ok) {
          const data = await res.json();
          const target = state.museum.quotes.find((x) => x.id === qid);
          if (target) target.wah_count = data.wah_count;
          render();
          showToast("Wah-Wah recorded!");
        }
      } finally {
        btn.disabled = false;
      }
    });
  });

  document.getElementById("addQuoteForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await fetch("/api/museum", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${state.authToken}`,
      },
      body: JSON.stringify({
        action: "add_quote",
        authorId: document.getElementById("qAuthor").value,
        category: document.getElementById("qCategory").value,
        quote: document.getElementById("qText").value.trim(),
        context: document.getElementById("qContext").value.trim(),
      }),
    });
    const data = await res.json();
    if (res.ok && data.quote) {
      state.museum.quotes = [data.quote, ...state.museum.quotes];
      showToast("Quote pinned to Hall of Fame!");
      render();
    } else {
      showToast(data.error || "Could not add quote");
    }
  });
}

function renderChronicles() {
  if (!state.museum.loaded) {
    appEl.innerHTML = `<div class="container"><div class="empty-state">Loading Kabila Chronicles…</div></div>`;
    return;
  }

  const eras = state.museum.chronicles || [];
  appEl.innerHTML = `
    <div class="container">
      <section class="museum-hero">
        <div class="hero-kicker">The Kabila Chronicles · 2023–2026</div>
        <h1 class="museum-hero-title">From Gymbaz to Tokyo</h1>
        <p class="museum-hero-sub">The seven major eras of Kabila history — from hostel Maggi splits and El Clásico to poetry wars, Japan offers, and the 500-Patta Schism.</p>
      </section>

      <div class="timeline-list">
        ${eras
          .map((era) => {
            const relatedPoems = (era.related_poem_ids || [])
              .map((pid) => state.poems.find((p) => p.id === pid))
              .filter(Boolean);
            return `
            <article class="era-card">
              <div class="era-meta">
                <span class="era-period">Era ${String(era.era_order).padStart(2, "0")} · ${escapeHtml(era.period)}</span>
                <span class="form-badge">${escapeHtml(era.chat_era)}</span>
              </div>
              <h2 class="era-title">${escapeHtml(era.title)}</h2>
              <p class="era-subtitle">${escapeHtml(era.subtitle)}</p>
              <p class="era-summary">${escapeHtml(era.summary)}</p>
              ${
                (era.highlights || []).length
                  ? `<ul class="era-highlights">${era.highlights.map((h) => `<li>${escapeHtml(h)}</li>`).join("")}</ul>`
                  : ""
              }
              ${
                relatedPoems.length
                  ? `<div class="era-poems">
                      <span class="poem-date" style="font-weight:700;">Poems from this era:</span>
                      ${relatedPoems
                        .map(
                          (p) =>
                            `<a href="#/poem/${p.id}" class="btn-outline" style="padding:4px 11px; font-size:0.78rem;">${escapeHtml(p.titleEn)}</a>`
                        )
                        .join("")}
                    </div>`
                  : ""
              }
            </article>
          `;
          })
          .join("")}
      </div>
    </div>
  `;
}

function renderWiki() {
  if (!state.museum.loaded) {
    appEl.innerHTML = `<div class="container"><div class="empty-state">Loading Kabila Wiki…</div></div>`;
    return;
  }

  const entries = state.museum.wiki || [];
  const categories = ["All", ...Array.from(new Set(entries.map((e) => e.category)))];
  const q = state.wikiSearch.trim().toLowerCase();
  const filtered = entries.filter((e) => {
    if (state.wikiCategory !== "All" && e.category !== state.wikiCategory) return false;
    if (!q) return true;
    return (
      e.term.toLowerCase().includes(q) ||
      e.short_def.toLowerCase().includes(q) ||
      e.full_lore.toLowerCase().includes(q)
    );
  });

  appEl.innerHTML = `
    <div class="container">
      <section class="museum-hero">
        <div class="hero-kicker">Kabila Lughat · Inside-Joke Encyclopedia</div>
        <h1 class="museum-hero-title">The Kabila Wiki</h1>
        <p class="museum-hero-sub">Every mythical empire, cosmic weapon, schism, and running gag explained for posterity.</p>
      </section>

      ${
        state.currentAuthor
          ? `
        <details class="wrapped-panel" style="padding:18px 22px;">
          <summary style="cursor:pointer; font-weight:700; color:var(--indigo);">+ Add New Lore Term to Kabila Wiki</summary>
          <form id="addWikiForm" style="margin-top:16px;">
            <div class="editor-meta-row">
              <div class="form-field">
                <label class="form-label" for="wTerm">Term / Lore Name *</label>
                <input class="form-input" id="wTerm" type="text" placeholder="e.g. Operation Meja" required />
              </div>
              <div class="form-field">
                <label class="form-label" for="wCategory">Category</label>
                <select class="form-select" id="wCategory">
                  <option>Lore</option>
                  <option>Historical Event</option>
                  <option>Artifact</option>
                  <option>Catchphrase</option>
                  <option>Philosophy</option>
                  <option>Career</option>
                </select>
              </div>
            </div>
            <div class="form-field">
              <label class="form-label" for="wShort">One-Line Definition *</label>
              <input class="form-input" id="wShort" type="text" placeholder="Short punchy definition" required />
            </div>
            <div class="form-field">
              <label class="form-label" for="wLore">Full Lore &amp; Backstory</label>
              <textarea class="form-textarea" id="wLore" style="min-height:110px" placeholder="Full story behind this inside joke…"></textarea>
            </div>
            <button type="submit" class="btn-primary">Add to Wiki</button>
          </form>
        </details>
      `
          : ""
      }

      <div class="filter-bar">
        <div class="filter-pills">
          ${categories
            .map(
              (c) =>
                `<button type="button" class="pill-btn ${state.wikiCategory === c ? "active" : ""}" data-wcat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
            )
            .join("")}
        </div>
        <input type="search" id="wikiSearchInput" class="sort-select" style="min-width:200px" placeholder="Filter wiki terms…" value="${escapeHtml(state.wikiSearch)}" />
      </div>

      <div class="wiki-grid">
        ${filtered
          .map((e) => {
            const members = (e.related_members || [])
              .map((mid) => getAuthorById(mid))
              .filter(Boolean);
            return `
            <article class="wiki-card">
              <div><span class="form-badge">${escapeHtml(e.category)}</span></div>
              <h2 class="wiki-term">${escapeHtml(e.term)}</h2>
              <p class="wiki-short">${escapeHtml(e.short_def)}</p>
              <p class="wiki-lore">${escapeHtml(e.full_lore)}</p>
              ${
                members.length
                  ? `<div style="display:flex; gap:8px; flex-wrap:wrap; padding-top:12px; border-top:1px solid var(--surface-warm);">
                      ${members
                        .map(
                          (m) =>
                            `<a href="#/poet/${m.id}" class="card-author-link" style="font-size:0.78rem;"><span class="mini-dot" style="background:${m.accent}; width:20px; height:20px; font-size:0.6rem;">${escapeHtml(m.initials)}</span><span>${escapeHtml(m.penName)}</span></a>`
                        )
                        .join("")}
                    </div>`
                  : ""
              }
            </article>
          `;
          })
          .join("")}
      </div>
    </div>
  `;

  appEl.querySelectorAll("[data-wcat]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.wikiCategory = btn.dataset.wcat;
      render();
    });
  });

  document.getElementById("wikiSearchInput")?.addEventListener("input", (e) => {
    state.wikiSearch = e.target.value;
    render();
  });

  document.getElementById("addWikiForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const res = await fetch("/api/museum", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${state.authToken}`,
      },
      body: JSON.stringify({
        action: "add_wiki",
        term: document.getElementById("wTerm").value.trim(),
        category: document.getElementById("wCategory").value,
        shortDef: document.getElementById("wShort").value.trim(),
        fullLore: document.getElementById("wLore").value.trim(),
      }),
    });
    const data = await res.json();
    if (res.ok && data.entry) {
      state.museum.wiki = [...state.museum.wiki, data.entry].sort((a, b) =>
        a.term.localeCompare(b.term)
      );
      showToast("Added to Kabila Wiki!");
      render();
    } else {
      showToast(data.error || "Could not add wiki entry");
    }
  });
}

function renderAlliances() {
  if (!state.museum.loaded) {
    appEl.innerHTML = `<div class="container"><div class="empty-state">Loading Alliance &amp; Roast Map…</div></div>`;
    return;
  }

  const alliances = state.museum.alliances || [];
  const activeAuthors = state.authors.filter((a) => !a.isRedacted);

  // Place 6 members in a clean hexagon SVG
  const cx = 310;
  const cy = 165;
  const radius = 120;
  const coords = {};
  activeAuthors.forEach((a, i) => {
    const angle = (Math.PI * 2 * i) / Math.max(1, activeAuthors.length) - Math.PI / 2;
    coords[a.id] = {
      x: Math.round(cx + radius * Math.cos(angle)),
      y: Math.round(cy + radius * Math.sin(angle)),
      author: a,
    };
  });

  const maxPair = Math.max(
    ...alliances.map((al) => (al.mentions_ab || 0) + (al.mentions_ba || 0)),
    1
  );

  const edgesSvg = alliances
    .map((al) => {
      const p1 = coords[al.member_a];
      const p2 = coords[al.member_b];
      if (!p1 || !p2) return "";
      const total = (al.mentions_ab || 0) + (al.mentions_ba || 0);
      const sw = (1.5 + (total / maxPair) * 5.5).toFixed(1);
      const color =
        al.stance === "Rivalry"
          ? "#B44332"
          : al.stance === "Alliance"
          ? "#2D7A56"
          : "#B88A44";
      return `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="${color}" stroke-width="${sw}" stroke-opacity="0.55"><title>${al.label}: ${total} mentions</title></line>`;
    })
    .join("");

  const nodesSvg = Object.values(coords)
    .map(
      ({ x, y, author }) => `
      <a href="#/poet/${author.id}">
        <circle cx="${x}" cy="${y}" r="26" fill="${author.accent}" stroke="#FAF7F2" stroke-width="3" />
        <text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#FFFFFF">${escapeHtml(author.penName)}</text>
      </a>
    `
    )
    .join("");

  appEl.innerHTML = `
    <div class="container">
      <section class="museum-hero">
        <div class="hero-kicker">Geopolitics of Kabila · Mention Forensics</div>
        <h1 class="museum-hero-title">Alliance &amp; Roast Map</h1>
        <p class="museum-hero-sub">Computed from real @mentions and name-references across 41,664 messages — thicker lines mean heavier obsession.</p>
      </section>

      <section class="network-card">
        <svg viewBox="0 0 620 330" style="width:100%; max-width:620px; height:auto;" role="img" aria-label="Kabila alliance and roast network">
          ${edgesSvg}
          ${nodesSvg}
        </svg>
        <div style="display:flex; justify-content:center; gap:16px; flex-wrap:wrap; margin-top:8px; font-size:0.78rem; color:var(--ink-muted);">
          <span><strong style="color:#B44332;">━</strong> Rivalry</span>
          <span><strong style="color:#B88A44;">━</strong> Frenemies / Chaos Pact</span>
          <span><strong style="color:#2D7A56;">━</strong> Alliance</span>
        </div>
      </section>

      <div class="alliances-grid">
        ${alliances
          .map((al) => {
            const a = getAuthorById(al.member_a) || { name: al.member_a, penName: al.member_a };
            const b = getAuthorById(al.member_b) || { name: al.member_b, penName: al.member_b };
            const stanceCls = al.stance.toLowerCase().replace(/\s+/g, "-");
            return `
            <article class="alliance-card">
              <div class="poem-card-top">
                <span class="stance-badge ${stanceCls}">${escapeHtml(al.stance)}</span>
                <span class="poem-date">${(al.mentions_ab + al.mentions_ba).toLocaleString()} combined mentions</span>
              </div>
              <h2 class="wiki-term" style="font-size:1.38rem; margin-top:6px;">${escapeHtml(al.label)}</h2>
              <div class="mention-counts">
                <span>${escapeHtml(a.penName)} → ${escapeHtml(b.penName)}: <strong>${al.mentions_ab}</strong></span>
                <span>${escapeHtml(b.penName)} → ${escapeHtml(a.penName)}: <strong>${al.mentions_ba}</strong></span>
              </div>
              <p class="award-blurb">${escapeHtml(al.description)}</p>
            </article>
          `;
          })
          .join("")}
      </div>
    </div>
  `;
}

function setScript(nextScript) {
  if (state.script === nextScript) return;
  state.script = nextScript;
  render();
}

function render() {
  const route = parseRoute();
  updateHeaderUI(route);

  if (route.view === "poets") {
    renderPoetsDirectory();
  } else if (route.view === "poet") {
    renderAuthorPlaylist(route.authorId);
  } else if (route.view === "poem") {
    renderPoemReader(route.poemId, route.params);
  } else if (route.view === "wrapped") {
    renderWrapped();
  } else if (route.view === "quotes") {
    renderQuotes();
  } else if (route.view === "chronicles") {
    renderChronicles();
  } else if (route.view === "wiki") {
    renderWiki();
  } else if (route.view === "alliances") {
    renderAlliances();
  } else if (route.view === "studio") {
    renderStudio(route.params);
  } else {
    renderFeed();
  }
}

async function hydrateFromApi() {
  try {
    const [poemsRes, museumRes] = await Promise.all([
      fetch("/api/poems"),
      fetch("/api/museum"),
    ]);
    if (poemsRes.ok) {
      const data = await poemsRes.json();
      state.dbConfigured = Boolean(data.configured);
      state.dataSource = data.source || "supabase";
      state.authors = Array.isArray(data.authors) ? data.authors : [];
      state.poems = Array.isArray(data.poems) ? data.poems : [];
    }
    if (museumRes.ok) {
      const mData = await museumRes.json();
      state.museum = {
        loaded: true,
        wrapped: mData.wrapped || null,
        quotes: Array.isArray(mData.quotes) ? mData.quotes : [],
        chronicles: Array.isArray(mData.chronicles) ? mData.chronicles : [],
        wiki: Array.isArray(mData.wiki) ? mData.wiki : [],
        alliances: Array.isArray(mData.alliances) ? mData.alliances : [],
      };
    }
  } catch {
    state.dbConfigured = false;
  } finally {
    state.loading = false;
  }

  if (state.authToken) {
    try {
      const authRes = await fetch("/api/auth", {
        headers: { Authorization: `Bearer ${state.authToken}` },
      });
      if (authRes.ok) {
        const authData = await authRes.json();
        state.currentAuthor = authData.author;
      } else if (authRes.status === 401) {
        state.authToken = "";
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      }
    } catch {
      // Ignore network error during session check
    }
  }

  render();
}

// Global script switcher
document.querySelectorAll(".site-header .script-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    setScript(btn.dataset.script);
  });
});

// Live search
searchInput.addEventListener("input", (e) => {
  state.search = e.target.value;
  const route = parseRoute();
  if (route.view !== "feed" && state.search.trim().length > 0) {
    window.location.hash = "#/";
  } else {
    render();
  }
});

window.addEventListener("hashchange", () => {
  window.scrollTo({ top: 0, behavior: "instant" });
  state.authorFilterForm = "all";
  render();
});

// Initial render + live API hydration
render();
hydrateFromApi();
