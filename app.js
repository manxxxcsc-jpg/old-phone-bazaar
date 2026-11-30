
(() => {
  "use strict";

  // SUPABASE CONNECTION
  const SUPABASE_URL = "https://jdaokyirlwzmgjclpbri.supabase.co";
  const SUPABASE_KEY = "sb_publishable_SXN4M4wy-8sL3B-47aqpFA_mxCRrd4W";

  if (!window.supabase) {
    alert("Supabase library could not load.");
    return;
  }

  const client = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
  );

  window.oldPhoneBazaar = client;

  const $ = id => document.getElementById(id);
  const page = location.pathname.split("/").pop() || "index.html";

  let activeConversation = null;
  let messageChannel = null;

  // COMMON FUNCTIONS

  function msg(id, text, type = "") {
    const el = $(id);
    if (!el) return;
    el.textContent = text;
    el.className = "status" + (type ? " " + type : "");
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);
  }

  function money(value) {
    return "₹" + Number(value || 0).toLocaleString("en-IN");
  }

  async function session() {
    const { data, error } = await client.auth.getSession();
    if (error) console.error(error);
    return data?.session || null;
  }

  // CUSTOMER LOGIN / SIGNUP

  function authEmail() {
    return $("auth-email")?.value.trim()
      || $("login-email")?.value.trim()
      || $("signup-email")?.value.trim()
      || "";
  }

  function authPassword() {
    return $("auth-password")?.value
      || $("login-password")?.value
      || $("signup-password")?.value
      || "";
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
    const email = authEmail();
    const password = authPassword();
    const name = $("auth-name")?.value.trim() || "";

    if (!email || !password || password.length < 6) {
      msg("auth-status", "Enter email and password of at least 6 characters.", "error");
      return;
    }

    const { error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name }
      }
    });

    if (error) {
      msg("auth-status", error.message, "error");
      return;
    }

    msg(
      "auth-status",
      "Account created. Verify your email if confirmation is required.",
      "success"
    );
  }

  async function login() {
    const email = authEmail();
    const password = authPassword();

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
    if (messageChannel) {
      await client.removeChannel(messageChannel);
      messageChannel = null;
    }

    await client.auth.signOut();
    activeConversation = null;
    await refreshAuth();
    await loadConversations();
    msg("chat-status", "Logged out.");
  }

  $("signup-btn")?.addEventListener("click", signUp);
  $("login-btn")?.addEventListener("click", login);
  $("logout-btn")?.addEventListener("click", logout);

  // PHONE LISTINGS

  async function loadListings() {
    const host = $("phone-listings");
    if (!host) return;

    msg("listing-status", "Loading approved phones...");

    let query = client
      .from("listings")
      .select("*")
      .eq("status", "approved")
      .order("created_at", { ascending: false });

    const term = $("search-term")?.value.trim();
    const city = $("search-city")?.value.trim();
    const category = $("search-category")?.value;

    if (term) {
      const safeTerm = term.replace(/[%_,()]/g, " ");
      query = query.or(
        `brand.ilike.%${safeTerm}%,model.ilike.%${safeTerm}%`
      );
    }

    if (city) {
      query = query.ilike("city", `%${city}%`);
    }

    if (category) {
      query = query.eq("category", category);
    }

    if (page === "vintage.html") {
      query = query.eq("category", "Vintage phone");
    }

    const { data, error } = await query;

    if (error) {
      msg("listing-status", error.message, "error");
      return;
    }

    msg(
      "listing-status",
      data.length ? `${data.length} phone(s) available` : "No approved phones found."
    );

    host.innerHTML = (data || []).map(item => {
      const photo = item.photos?.[0];

      return `
        <article class="phone-card">
          ${photo
            ? `<img src="${escapeHtml(photo)}" alt="Phone photo">`
            : `<div class="no-photo">No photo available</div>`}

          <div class="body">
            <h3>${escapeHtml(item.brand)} ${escapeHtml(item.model)}</h3>
            <div class="price">${money(item.price)}</div>
            <p>${escapeHtml(item.condition || "")} · ${escapeHtml(item.city || "")}</p>
            <p>${escapeHtml(item.ram_storage || "")}</p>
            <p>${escapeHtml(item.category || "")}</p>
            <p>${escapeHtml(item.description || "")}</p>

            <button class="btn chat-seller"
              data-listing="${escapeHtml(item.id)}"
              data-seller="${escapeHtml(item.seller_id)}">
              Chat with Seller
            </button>
          </div>
        </article>
      `;
    }).join("");

    host.querySelectorAll(".chat-seller").forEach(button => {
      button.addEventListener("click", () => {
        startConversation(
          button.dataset.listing,
          button.dataset.seller
        );
      });
    });
  }

  $("search-form")?.addEventListener("submit", event => {
    event.preventDefault();
    loadListings();
  });

  loadListings();

  // START BUYER / SELLER CONVERSATION

  async function startConversation(listingId, sellerId) {
    const s = await session();

    if (!s) {
      alert("Please login first.");
      location.href = "chat.html";
      return;
    }

    if (s.user.id === sellerId) {
      alert("You cannot chat with yourself.");
      return;
    }

    const { data: existing, error: findError } = await client
      .from("conversations")
      .select("*")
      .eq("listing_id", listingId)
      .eq("buyer_id", s.user.id)
      .eq("seller_id", sellerId)
      .maybeSingle();

    if (findError) {
      alert(findError.message);
      return;
    }

    let conversation = existing;

    if (!conversation) {
      const { data, error } = await client
        .from("conversations")
        .insert({
          listing_id: listingId,
          buyer_id: s.user.id,
          seller_id: sellerId
        })
        .select()
        .single();

      if (error) {
        alert(error.message);
        return;
      }

      conversation = data;
    }

    location.href =
      "chat.html?conversation=" + encodeURIComponent(conversation.id);
  }

  // PRIVATE CHAT CONVERSATIONS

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
      .or(
        `buyer_id.eq.${s.user.id},seller_id.eq.${s.user.id}`
      )
      .order("created_at", { ascending: false });

    if (error) {
      host.textContent = error.message;
      return;
    }

    if (!data?.length) {
      host.textContent =
        "No conversations yet. Open a phone listing and choose Chat with Seller.";
      return;
    }

    host.innerHTML = data.map(c => `
      <button type="button"
        class="btn outline convo-btn"
        data-id="${escapeHtml(c.id)}"
        style="display:block;width:100%;margin:7px 0;text-align:left">
        Conversation · ${escapeHtml(c.id.slice(0, 8))}
      </button>
    `).join("");

    host.querySelectorAll(".convo-btn").forEach(button => {
      button.addEventListener("click", () => {
        selectConversation(button.dataset.id);
      });
    });

    const requested = new URLSearchParams(location.search).get("conversation");

    if (requested && data.some(c => c.id === requested)) {
      await selectConversation(requested);
    }
  }

  // OPEN SELECTED CHAT

  async function selectConversation(id) {
    const s = await session();

    if (!s) {
      msg("chat-status", "Please login first.", "error");
      return;
    }

    const { data: conversation, error: checkError } = await client
      .from("conversations")
      .select("id")
      .eq("id", id)
      .or(
        `buyer_id.eq.${s.user.id},seller_id.eq.${s.user.id}`
      )
      .maybeSingle();

    if (checkError || !conversation) {
      msg("chat-status", "Conversation not found or access denied.", "error");
      return;
    }

    activeConversation = id;

    if (messageChannel) {
      await client.removeChannel(messageChannel);
      messageChannel = null;
    }

    await loadMessages();

    messageChannel = client
      .channel("private-chat-" + id)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: "conversation_id=eq." + id
        },
        () => {
          loadMessages();
        }
      )
      .subscribe();

    msg("chat-status", "Conversation opened.", "success");
  }

  // LOAD CHAT MESSAGES

  async function loadMessages() {
    const host = $("chat-messages");
    if (!host || !activeConversation) return;

    const { data, error } = await client
      .from("messages")
      .select("*")
      .eq("conversation_id", activeConversation)
      .order("created_at", { ascending: true });

    if (error) {
      host.textContent = error.message;
      return;
    }

    const s = await session();

    host.innerHTML = (data || []).map(message => `
      <div class="msg ${message.sender_id === s?.user.id ? "mine" : ""}">
        ${escapeHtml(message.message)}
        <div class="small">
          ${new Date(message.created_at).toLocaleString()}
        </div>
      </div>
    `).join("") || "No messages yet.";

    host.scrollTop = host.scrollHeight;
  }

  // SEND MESSAGE

  $("message-form")?.addEventListener("submit", async event => {
    event.preventDefault();

    const s = await session();
    const input = $("message-text");
    const text = input?.value.trim();

    if (!s) {
      msg("chat-status", "Please login first.", "error");
      return;
    }

    if (!activeConversation) {
      msg("chat-status", "Select a conversation first.", "error");
      return;
    }

    if (!text) return;

    const { error } = await client
      .from("messages")
      .insert({
        conversation_id: activeConversation,
        sender_id: s.user.id,
        message: text
      });

    if (error) {
      msg("chat-status", error.message, "error");
      return;
    }

    input.value = "";
    await loadMessages();
    msg("chat-status", "Message sent successfully.", "success");
  });

  // SELL PHONE AND UPLOAD PHOTOS

  $("sell-form")?.addEventListener("submit", async event => {
    event.preventDefault();

    const s = await session();

    if (!s) {
      msg("sell-status", "Please login before selling a phone.", "error");
      return;
    }

    const form = event.currentTarget;
    const fd = new FormData(form);

    const files = [...fd.getAll("photos")].filter(
      file => file instanceof File && file.size > 0
    );

    if (files.length > 5) {
      msg("sell-status", "You can upload up to 5 photos.", "error");
      return;
    }

    const photoUrls = [];

    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        msg("sell-status", file.name + " is larger than 5 MB.", "error");
        return;
      }

      if (!file.type.startsWith("image/")) {
        msg("sell-status", "Only image files are allowed.", "error");
        return;
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const path =
        `${s.user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}-${safeName}`;

      const { error: uploadError } = await client.storage
        .from("phone-photos")
        .upload(path, file, {
          upsert: false,
          contentType: file.type
        });

      if (uploadError) {
        msg("sell-status", "Photo upload failed: " + uploadError.message, "error");
        return;
      }

      const { data } = client.storage
        .from("phone-photos")
        .getPublicUrl(path);

      photoUrls.push(data.publicUrl);
    }

    const payload = {
      seller_id: s.user.id,
      brand: fd.get("brand"),
      model: fd.get("model"),
      ram_storage: fd.get("ram_storage"),
      price: Number(fd.get("price")),
      condition: fd.get("condition"),
      city: fd.get("city"),
      category: fd.get("category"),
      description: fd.get("description"),
      photos: photoUrls,
      status: "pending"
    };

    const { error } = await client
      .from("listings")
      .insert(payload);

    if (error) {
      msg("sell-status", error.message, "error");
      return;
    }

    form.reset();

    msg(
      "sell-status",
      "Your phone listing was submitted for admin approval.",
      "success"
    );
  });

  // CONTACT FORM

  $("contact-form")?.addEventListener("submit", async event => {
    event.preventDefault();

    const form = event.currentTarget;
    const fd = new FormData(form);

    const { error } = await client
      .from("contact_messages")
      .insert({
        name: fd.get("name"),
        email: fd.get("email"),
        subject: fd.get("subject"),
        message: fd.get("message")
      });

    if (error) {
      msg("contact-status", error.message, "error");
      return;
    }

    form.reset();
    msg("contact-status", "Message sent successfully.", "success");
  });

  // ADMIN LOGIN

  $("admin-login")?.addEventListener("click", async () => {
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
  });

  // ADMIN LOGOUT

  $("admin-logout")?.addEventListener("click", async () => {
    await client.auth.signOut();
    location.href = "admin.html";
  });

  // ADMIN ACCESS CHECK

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

    if ($("admin-dashboard")) {
      $("admin-dashboard").classList.remove("hidden");
    }

    msg("admin-status", "Admin login successful.", "success");

    await loadPending();
  }

  // ADMIN PENDING LISTINGS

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

  // START PAGE INITIALIZATION

  if ($("app-status")) {
    msg("app-status", "Connected to Supabase. Public pages are ready.", "success");
  }

  refreshAuth();

  if ($("conversation-list")) {
    loadConversations();
  }

  if (page === "admin-dashboard.html") {
    checkAdminPage();
  }

  // NAVIGATION ACTIVE LINK

  document.querySelectorAll("nav a").forEach(link => {
    if (link.getAttribute("href") === page) {
      link.classList.add("active");
    }
  });

})();
          
