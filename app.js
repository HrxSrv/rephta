const TOKEN_STORAGE_KEY = "rephta_author_token";

const state = {
  authors: [],
  poems: [],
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
      (target === "studio" && route.view === "studio");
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
  } else if (route.view === "studio") {
    renderStudio(route.params);
  } else {
    renderFeed();
  }
}

async function hydrateFromApi() {
  try {
    const res = await fetch("/api/poems");
    if (res.ok) {
      const data = await res.json();
      state.dbConfigured = Boolean(data.configured);
      state.dataSource = data.source || "supabase";
      state.authors = Array.isArray(data.authors) ? data.authors : [];
      state.poems = Array.isArray(data.poems) ? data.poems : [];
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
