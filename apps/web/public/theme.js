// Runs before the first paint, so a chosen theme never flashes the other one. A separate file
// because the Content-Security-Policy does not allow inline scripts.
(function () {
  function apply(theme) {
    var root = document.documentElement;
    if (theme === "light" || theme === "dark") root.setAttribute("data-theme", theme);
    else root.removeAttribute("data-theme");
    // The browser's own chrome follows the page: one tag per system scheme, both forced when chosen.
    document.querySelectorAll('meta[name="theme-color"]').forEach(function (m) {
      var dark = theme === "dark" || (theme !== "light" && /dark/.test(m.media));
      m.content = dark ? "#0c0d10" : "#f6f7f9";
    });
  }
  window.applyTheme = apply;
  var saved = null;
  try {
    saved = localStorage.getItem("oncallkit.theme");
  } catch (e) {
    // Storage unavailable: follow the system.
  }
  apply(saved);
})();
