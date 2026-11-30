
(() => {
  "use strict";

  const SUPABASE_URL = "https://jdaokyirlwzmgjclpbri.supabase.co";
  const SUPABASE_KEY = "sb_publishable_SXN4M4wy-8sL3B-47aqpFA_mxCRrd4W";

  const client = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
  );

  const $ = id => document.getElementById(id);

  function msg(id, text, type = "") {
    const el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = "status " + type;
  }

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function money(value) {
    return "₹" + Number(value || 0).toLocaleString("en-IN");
  }

  async function session() {
    const { data } = await client.auth.getSession();
    return data.session;
  }

  async function refreshAuth() {
    const s = await session();

    msg(
      "auth-status",
      s ? "Signed in as " + s.user.email : "Not signed in",
      s ? "success" : ""
    );

    if ($("logout-btn")) {
      $("logout-btn").classList.toggle("hidden", !s);
    }

    return s;
  }

  async function signUp() {
    const email = $("signup-email")?.value.trim();
    const password = $("signup-password")?.value;

    if (!email || !password) {
      msg("auth-status", "Email and password are required.", "error");
      return;
    }

    const { error } = await client.auth.signUp({
      email,
      password
    });

    if (error) {
      msg("auth-status", error.message, "error");
      return;
    }

    msg("auth-status", "Account created. Please check your email if confirmation is required.", "success");
  }

  async function login() {
    const email = $("login-email")?.value.trim();
    const password = $("login-password")?.value;

    if (!email || !password) {
      msg("auth-status", "Enter email and password.", "error");
      return;
    }

    const { error } = await client.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      msg("auth-status", error.message, "error");
      return;
    }

    await refreshAuth();
    await loadConversations();
  }

  async function logout() {
    await client.auth.signOut();
    await refreshAuth();
    location.href = "index.html";
  }

  $("signup-btn")?.addEventListener("click", signUp);
  $("login-btn")?.addEventListener("click", login);
  $("logout-btn")?.addEventListener("click", logout);

  async function adminLogin() {
    const email = $("admin-email")?.value.trim();
    const password = $("admin-password")?.value;

    if (!email || !password) {
      msg("admin-status", "Enter admin email and password.", "error");
      return;
    }

    const { error } = await client.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      msg("admin-status", error.message, "error");
      return;
    }

    const s = await session();

    const { data: profile, error: profileError } = await client
      .from("profiles")
      .select("role")
      .eq("id", s.user.id)
      .maybeSingle();

    if (profileError || profile?.role !== "admin") {
      await client.auth.signOut();
      msg("admin-status", "This account is not authorized as admin.", "error");
      return;
    }

    location.href = "admin-dashboard.html";
  }

  $("admin-login")?.addEventListener("click", adminLogin);

  $("admin-logout")?.addEventListener("click", async () => {
    await client.auth.signOut();
    location.href = "admin.html";
  });

  async function checkAdminPage() {
    const s = await session();

    if (!s) {
      location.href = "admin.html";
      return;
    }

    const { data: profile, error } = await client
      .from("profiles")
      .select("role")
      .eq("id", s.user.id)
      .maybeSingle();

    if (error || profile?.role !== "admin") {
      await client.auth.signOut();
      location.href = "admin.html";
      return;
    }

    msg("admin-status", "Admin login successful.", "success");
    await loadPending();
  }

  async function loadPending() {
    const host = $("pending-listings");
    if (!host) return;

    host.textContent = "Loading pending listings...";

    const { data, error } = await client
      .from("listings")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (error) {
      host.textContent = error.message;
      return;
    }

    if (!data?.length) {
      host.textContent = "No pending listings.";
      return;
    }

    host.innerHTML = data.map(item => `
      <article class="phone-card">
        ${item.photos?.[0]
          ? `<img src="${escapeHtml(item.photos[0])}" alt="Phone photo">`
          : ""}
        <div class="body">
          <h3>${escapeHtml(item.brand)} ${escapeHtml(item.model)}</h3>
          <p>${money(item.price)} · ${escapeHtml(item.city)}</p>
          <p>${escapeHtml(item.description || "")}</p>
          <button class="btn approve"
            data-id="${escapeHtml(item.id)}"
            data-status="approved">Approve</button>
          <button class="btn outline approve"
            data-id="${escapeHtml(item.id)}"
            data-status="rejected">Reject</button>
        </div>
      </article>
    `).join("");

    host.querySelectorAll(".approve").forEach(button => {
      button.addEventListener("click", async () => {
        const { error } = await client
          .from("listings")
          .update({ status: button.dataset.status })
          .eq("id", button.dataset.id);

        if (error) {
          alert(error.message);
          return;
        }

        await loadPending();
      });
    });
  }

  async function sellPhone() {
    const s = await session();

    if (!s) {
      msg("sell-status", "Please login before selling a phone.", "error");
      return;
    }

    const brand = $("phone-brand")?.value.trim();
    const model = $("phone-model")?.value.trim();
    const price = Number($("phone-price")?.value);
    const city = $("phone-city")?.value.trim();
    const description = $("phone-description")?.value.trim();
    const photos = $("phone-photos")?.files;

    if (!brand || !model || !price || !city) {
      msg("sell-status", "Please fill all required fields.", "error");
      return;
    }

    const photoUrls = [];

    if (photos?.length) {
      for (const file of photos) {
        if (file.size > 5 * 1024 * 1024) {
          msg("sell-status", "Each photo must be under 5 MB.", "error");
          return;
        }

        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${s.user.id}/${Date.now()}-${safeName}`;

        const { error: uploadError } = await client.storage
          .from("phone-photos")
          .upload(path, file);

        if (uploadError) {
          msg("sell-status", uploadError.message, "error");
          return;
        }

        const { data } = client.storage
          .from("phone-photos")
          .getPublicUrl(path);

        photoUrls.push(data.publicUrl);
      }
    }

    const { error } = await client.from("listings").insert({
      seller_id: s.user.id,
      brand,
      model,
      price,
      city,
      description,
      photos: photoUrls,
      status: "pending"
    });

    if (error) {
      msg("sell-status", error.message, "error");
      return;
    }

    msg("sell-status", "Phone submitted for admin approval.", "success");
  }

  $("sell-submit")?.addEventListener("click", sellPhone);

  async function loadConversations() {
    const host = $("conversation-list");
    if (!host) return;

    const s = await session();

    if (!s) {
      host.textContent = "Please sign in first.";
      return;
    }

    const { data, error } = await client
      .from("conversations")
      .select("id,listing_id,buyer_id,seller_id,created_at")
      .or(`buyer_id.eq.${s.user.id},seller_id.eq.${s.user.id}`)
      .order("created_at", { ascending: false });

    if (error) {
      host.textContent = error.message;
      return;
    }

    if (!data?.length) {
      host.textContent = "No conversations yet.";
      return;
    }

    host.innerHTML = data.map(conversation => `
      <article class="card">
        <p>Conversation</p>
        <a href="chat.html?conversation=${encodeURIComponent(conversation.id)}">
          Open Chat
        </a>
      </article>
    `).join("");
  }

  client.auth.onAuthStateChange(() => {
    setTimeout(async () => {
      await refreshAuth();
      await loadConversations();
    }, 0);
  });

  refreshAuth().then(loadConversations);

  if ($("admin-login")) {
    // Admin login page: login is handled by the button above.
  }

  if (location.pathname.endsWith("admin-dashboard.html")) {
    checkAdminPage();
  }

  if ($("app-status")) {
    msg("app-status", "Connected to Supabase. Public pages are ready.", "success");
  }

})();
