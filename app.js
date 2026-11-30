// OLD PHONE BAZAAR - Shared JavaScript

document.addEventListener("DOMContentLoaded", function () {

  // Current page navigation highlight
  const currentPage = location.pathname.split("/").pop() || "index.html";

  document.querySelectorAll("nav a").forEach(function (link) {
    const page = link.getAttribute("href");
    if (page === currentPage) {
      link.classList.add("active");
    }
  });

  // Demo form message
  document.querySelectorAll("[data-demo-form]").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();

      alert(
        "OLD PHONE BAZAAR: Database connection is not configured yet. Please wait for the final setup."
      );
    });
  });

  console.log("OLD PHONE BAZAAR loaded successfully.");
});
