(() => {
  const SUPABASE_URL = "https://jdaokyirlwzmgjclpbri.supabase.co";
  const SUPABASE_KEY = "sb_publishable_SXN4M4wy-8sL3B-47aqpFA_mxCRrd4W";
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  window.oldPhoneBazaar = client;
  const $ = (id) => document.getElementById(id);
  const page = location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll("nav a").forEach(a => { if (a.getAttribute("href") === page) a.classList.add("active"); });
  const msg = (id, text, type="") => { const el=$(id); if(el){el.textContent=text;el.className="status"+(type?" "+type:"");} };
  const money = n => "₹" + Number(n||0).toLocaleString("en-IN");
  const escapeHtml = s => String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  async function session(){ const {data}=await client.auth.getSession(); return data.session; }
  async function refreshAuth(){
    const s=await session();
    ["auth-status"].forEach(id=>msg(id,s?`Signed in as ${s.user.email}`:"Not signed in",s?"success":""));
    ["logout-btn"].forEach(id=>{if($(id))$(id).classList.toggle("hidden",!s);});
    return s;
  }
  async function signUp(){
    const email=$("auth-email")?.value.trim(), password=$("auth-password")?.value, name=$("auth-name")?.value.trim();
    if(!email||!password||password.length<6){msg("auth-status","Enter email and a password of at least 6 characters.","error");return;}
    const {error}=await client.auth.signUp({email,password,options:{data:{full_name:name||""}}});
    msg("auth-status",error?error.message:"Account request sent. If email confirmation is enabled, verify your email before logging in.",error?"error":"success");
  }
  async function login(){
    const email=$("auth-email")?.value.trim(), password=$("auth-password")?.value;
    const {error}=await client.auth.signInWithPassword({email,password});
    msg("auth-status",error?error.message:"Login successful.",error?"error":"success");
    await refreshAuth();
  }
  async function logout(){await client.auth.signOut();await refreshAuth();msg("auth-status","Logged out.");}
  $("signup-btn")?.addEventListener("click",signUp);
  $("login-btn")?.addEventListener("click",login);
  $("logout-btn")?.addEventListener("click",logout);
  client.auth.onAuthStateChange(()=>{
  setTimeout(async()=>{await refreshAuth(); await loadConversations();},0);
});
refreshAuth().then(loadConversations);

  async function loadListings(){
    const host=$("phone-listings"); if(!host)return;
    const status=$("listing-status"); if(status)status.textContent="Loading approved phones...";
    let q=client.from("listings").select("*").eq("status","approved").order("created_at",{ascending:false});
    const term=$("search-term")?.value.trim(); const city=$("search-city")?.value.trim(); const cat=$("search-category")?.value;
    if(term) q=q.or(`brand.ilike.%${term}%,model.ilike.%${term}%`);
    if(city) q=q.ilike("city",`%${city}%`);
    if(cat) q=q.eq("category",cat);
    if(page==="vintage.html") q=q.eq("category","Vintage phone");
    const {data,error}=await q;
    if(error){if(status)status.textContent=error.message;return;}
    if(status)status.textContent=data.length?`${data.length} phone(s) available`:"No approved phones found yet.";
    host.innerHTML=data.map(item=>{
      const img=item.photos?.[0]||"";
      return `<article class="phone-card">${img?`<img src="${escapeHtml(img)}" alt="Phone photo">`:`<div style="height:190px;display:grid;place-items:center;background:#eef2f8;color:#64748b">No photo</div>`}<div class="body"><h3>${escapeHtml(item.brand)} ${escapeHtml(item.model)}</h3><div class="price">${money(item.price)}</div><p>${escapeHtml(item.condition||"")} · ${escapeHtml(item.city||"")}</p><p class="small">${escapeHtml(item.ram_storage||"")} ${escapeHtml(item.category||"")}</p><p>${escapeHtml(item.description||"")}</p><button class="btn chat-seller" data-seller="${escapeHtml(item.seller_id)}" data-listing="${escapeHtml(item.id)}">Chat with seller</button></div></article>`;
    }).join("");
    host.querySelectorAll(".chat-seller").forEach(b=>b.addEventListener("click",()=>startConversation(b.dataset.listing,b.dataset.seller)));
  }
  $("search-form")?.addEventListener("submit",e=>{e.preventDefault();loadListings();});
  loadListings();

  async function startConversation(listingId,sellerId){
    const s=await session(); if(!s){alert("Please sign in on Private Chat page first.");location.href="chat.html";return;}
    if(s.user.id===sellerId){alert("You cannot start a chat with your own listing.");return;}
    const {data:existing}=await client.from("conversations").select("*").eq("listing_id",listingId).eq("buyer_id",s.user.id).eq("seller_id",sellerId).maybeSingle();
    let convo=existing;
    if(!convo){
      const {data,error}=await client.from("conversations").insert({listing_id:listingId,buyer_id:s.user.id,seller_id:sellerId}).select().single();
      if(error){alert(error.message);return;} convo=data;
    }
    location.href="chat.html?conversation="+convo.id;
  }
  let activeConversation=null;
  async function loadConversations(){
    const s=await session(), host=$("conversation-list"); if(!host)return;
    if(!s){host.textContent="Please sign in first.";return;}
    const {data,error}=await client.from("conversations").select("id,listing_id,buyer_id,seller_id,created_at").order("created_at",{ascending:false});
    if(error){host.textContent=error.message;return;}
    if(!data.length){host.textContent="No conversations yet. Open a phone listing and choose Chat with seller.";return;}
    host.innerHTML=data.map(c=>`<button class="btn outline convo-btn" data-id="${c.id}" style="display:block;width:100%;margin:7px 0;text-align:left">Conversation · ${c.id.slice(0,8)}</button>`).join("");
    host.querySelectorAll(".convo-btn").forEach(b=>b.addEventListener("click",()=>selectConversation(b.dataset.id)));
    const requested=new URLSearchParams(location.search).get("conversation");
    if(requested && data.some(c=>c.id===requested)) await selectConversation(requested);
  }
  async function selectConversation(id){
    activeConversation=id;
    const {data,error}=await client.from("messages").select("*").eq("conversation_id",id).order("created_at",{ascending:true});
    const host=$("chat-messages"); if(!host)return;
    if(error){host.textContent=error.message;return;}
    const s=await session();
    host.innerHTML=(data||[]).map(m=>`<div class="msg ${m.sender_id===s?.user.id?"mine":""}">${escapeHtml(m.message)}<div class="small">${new Date(m.created_at).toLocaleString()}</div></div>`).join("");
    host.scrollTop=host.scrollHeight;
    msg("chat-status","Conversation opened.","success");
  }
  $("message-form")?.addEventListener("submit",async e=>{
    e.preventDefault(); const s=await session(), text=$("message-text").value.trim();
    if(!s){msg("chat-status","Please log in first.","error");return;}
    if(!activeConversation){msg("chat-status","Select a conversation first.","error");return;}
    if(!text)return;
    const {error}=await client.from("messages").insert({conversation_id:activeConversation,sender_id:s.user.id,message:text});
    if(error){msg("chat-status",error.message,"error");return;}
    $("message-text").value=""; await selectConversation(activeConversation);
  });
  loadConversations();

  $("sell-form")?.addEventListener("submit",async e=>{
    e.preventDefault(); const s=await session(); if(!s){msg("sell-status","Please create an account or log in first.","error");return;}
    const f=e.currentTarget, fd=new FormData(f), files=[...(fd.getAll("photos")||[])].filter(x=>x instanceof File && x.size>0);
    if(files.length>5){msg("sell-status","You can upload up to 5 photos.","error");return;}
    const urls=[];
    for(const file of files){
      if(file.size>5*1024*1024){msg("sell-status",`${file.name} is larger than 5 MB.`,"error");return;}
      if(!file.type.startsWith("image/")){msg("sell-status","Only image files are allowed.","error");return;}
      const path=`${s.user.id}/${Date.now()}-${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
      const {error:upErr}=await client.storage.from("phone-photos").upload(path,file,{upsert:false,contentType:file.type});
      if(upErr){msg("sell-status","Photo upload failed: "+upErr.message,"error");return;}
      const {data}=client.storage.from("phone-photos").getPublicUrl(path); urls.push(data.publicUrl);
    }
    const payload={seller_id:s.user.id,brand:fd.get("brand"),model:fd.get("model"),ram_storage:fd.get("ram_storage"),price:Number(fd.get("price")),condition:fd.get("condition"),city:fd.get("city"),category:fd.get("category"),description:fd.get("description"),photos:urls,status:"pending"};
    const {error}=await client.from("listings").insert(payload);
    if(error){msg("sell-status",error.message,"error");return;}
    f.reset();msg("sell-status","Your phone listing was submitted for admin review.","success");
  });

  $("contact-form")?.addEventListener("submit",async e=>{
    e.preventDefault();const fd=new FormData(e.currentTarget);
    const {error}=await client.from("contact_messages").insert({name:fd.get("name"),email:fd.get("email"),subject:fd.get("subject"),message:fd.get("message")});
    msg("contact-status",error?error.message:"Message sent successfully.",error?"error":"success");if(!error)e.currentTarget.reset();
  });

  $("admin-login")?.addEventListener("click",async()=>{
  const {error}=await client.auth.signInWithPassword({
    email:$("admin-email").value.trim(),
    password:$("admin-password").value
  });

  if(error){
    msg("admin-status",error.message,"error");
    return;
  }

  const s=await session();
  const {data:profile}=await client.from("profiles")
    .select("role")
    .eq("id",s.user.id)
    .maybeSingle();

  if(profile?.role!=="admin"){
    await client.auth.signOut();
    msg("admin-status","This account is not authorized as admin.","error");
    return;
  }

  location.href="admin-dashboard.html";
});
    const {error}=await client.auth.signInWithPassword({email:$("admin-email").value.trim(),password:$("admin-password").value});
    if(error){msg("admin-status",error.message,"error");return;}
    const s=await session();
    const {data:profile}=await client.from("profiles").select("role").eq("id",s.user.id).maybeSingle();
    if(profile?.role!=="admin"){await client.auth.signOut();msg("admin-status","This account is not authorized as admin.","error");return;}
    msg("admin-status","Admin login successful.","success");$("admin-dashboard").classList.remove("hidden");loadPending();
  });
  $("admin-logout")?.addEventListener("click",async()=>{await logout();$("admin-dashboard")?.classList.add("hidden");});
  async function loadPending(){
    const host=$("pending-listings");if(!host)return;
    const {data,error}=await client.from("listings").select("*").eq("status","pending").order("created_at",{ascending:true});
    if(error){host.textContent=error.message;return;}
    host.innerHTML=(data||[]).map(x=>`<article class="phone-card">${x.photos?.[0]?`<img src="${escapeHtml(x.photos[0])}">`:""}<div class="body"><h3>${escapeHtml(x.brand)} ${escapeHtml(x.model)}</h3><p>${money(x.price)} · ${escapeHtml(x.city)}</p><p>${escapeHtml(x.description||"")}</p><button class="btn approve" data-id="${x.id}" data-status="approved">Approve</button> <button class="btn outline approve" data-id="${x.id}" data-status="rejected">Reject</button></div></article>`).join("")||"No pending listings.";
    host.querySelectorAll(".approve").forEach(b=>b.addEventListener("click",async()=>{
      const {error}=await client.from("listings").update({status:b.dataset.status}).eq("id",b.dataset.id);
      if(error){alert(error.message);return;}loadPending();
    }));
  }
  if($("app-status")) msg("app-status","Connected to Supabase. Public pages are ready.","success");
})();
