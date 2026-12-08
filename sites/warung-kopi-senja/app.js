/* WarungForge template — render data dari warung.json (fallback: data bawaan).
   Tanpa dependensi. Harga diformat Rp (id-ID). Jam buka dihitung live. */
(function () {
  "use strict";

  var DEFAULT = {
    name: "Warung Kopi Senja",
    tagline: "Ngopi tubruk di bawah langit senja — hangat, murah, bikin betah.",
    about: "Warung kopi keluarga di pinggir jalan — tempat nongkrong warga, mahasiswa, dan pekerja pulang kantor.",
    hours: "07:00–22:00",
    hoursDetail: "Senin–Minggu<br>07:00–22:00 WIB",
    address: "Jl. Senja No. 12, Yogyakarta",
    whatsapp: "6281234567890",
    facilities: ["Wifi Gratis", "Parkir Luas", "Colokan di Setiap Meja"],
    updated: "2026-12-08",
    menu: [
      { category: "Kopi", items: [
        { name: "Kopi Tubruk", price: 8000, desc: "Kopi robusta diseduh manual, gula terpisah.", tag: "Paling Laris" },
        { name: "Kopi Susu Gula Aren", price: 12000, desc: "Es kopi susu gula aren asli, manisnya pas." }
      ]}
    ]
  };

  function rupiah(n) {
    return "Rp " + Number(n).toLocaleString("id-ID");
  }

  function waLink(number, text) {
    return "https://wa.me/" + number + "?text=" + encodeURIComponent(text || "Halo, saya mau pesan di warung.");
  }

  function isOpenNow(hours) {
    // hours: "07:00–22:00" (en-dash atau hyphen)
    var m = String(hours || "").match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
    if (!m) return null;
    var now = new Date();
    var mins = now.getHours() * 60 + now.getMinutes();
    var open = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    var close = parseInt(m[3], 10) * 60 + parseInt(m[4], 10);
    return close > open ? (mins >= open && mins < close) : (mins >= open || mins < close);
  }

  function render(data) {
    document.title = data.name + " — Ngopi Santai, Harga Warung";
    document.getElementById("warung-name").textContent = data.name;
    document.getElementById("warung-tagline").textContent = data.tagline;
    document.getElementById("warung-about").textContent = data.about;
    document.getElementById("meta-hours").textContent = "🕖 Buka " + data.hours;
    document.getElementById("info-hours").innerHTML = data.hoursDetail || data.hours;
    document.getElementById("info-address").textContent = data.address;
    document.getElementById("info-wa-number").textContent = "+" + data.whatsapp;
    document.getElementById("footer-name").textContent = data.name;
    document.getElementById("updated").textContent = data.updated || "";

    var link = waLink(data.whatsapp, "Halo " + data.name + ", saya mau pesan. Boleh lihat menunya?");
    ["cta-wa", "info-wa", "wa-float"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.href = link;
    });

    var open = isOpenNow(data.hours);
    var badge = document.getElementById("meta-open");
    if (open === true) { badge.textContent = "● Buka Sekarang"; }
    else if (open === false) { badge.textContent = "● Tutup — buka " + data.hours; badge.classList.add("closed"); }
    else { badge.style.display = "none"; }

    var fac = document.getElementById("facilities");
    fac.innerHTML = "";
    (data.facilities || []).forEach(function (f) {
      var li = document.createElement("li");
      li.textContent = "✓ " + f;
      fac.appendChild(li);
    });

    renderMenu(data.menu || []);
    var search = document.getElementById("search");
    search.addEventListener("input", function () { renderMenu(data.menu || [], search.value.trim().toLowerCase()); });
  }

  function renderMenu(menu, q) {
    var list = document.getElementById("menu-list");
    list.innerHTML = "";
    var shown = 0;
    menu.forEach(function (cat) {
      var items = (cat.items || []).filter(function (it) {
        if (!q) return true;
        return (it.name + " " + (it.desc || "") + " " + cat.category).toLowerCase().indexOf(q) !== -1;
      });
      if (!items.length) return;
      shown += items.length;
      var h = document.createElement("h3");
      h.className = "menu-cat";
      h.textContent = cat.category;
      var wrap = document.createElement("div");
      wrap.className = "menu-cat";
      wrap.appendChild(h);
      var grid = document.createElement("div");
      grid.className = "menu-items";
      items.forEach(function (it) {
        var card = document.createElement("article");
        card.className = "menu-item";
        var top = document.createElement("div");
        top.className = "menu-item-top";
        var nm = document.createElement("span");
        nm.className = "menu-item-name";
        nm.textContent = it.name;
        var pr = document.createElement("span");
        pr.className = "menu-item-price";
        pr.textContent = rupiah(it.price);
        top.appendChild(nm); top.appendChild(pr);
        card.appendChild(top);
        if (it.desc) { var d = document.createElement("p"); d.className = "menu-item-desc"; d.textContent = it.desc; card.appendChild(d); }
        if (it.tag) { var t = document.createElement("span"); t.className = "tag"; t.textContent = it.tag; card.appendChild(t); }
        grid.appendChild(card);
      });
      wrap.appendChild(grid);
      list.appendChild(wrap);
    });
    if (!shown) {
      var p = document.createElement("p");
      p.className = "menu-empty";
      p.textContent = "Tidak ada menu yang cocok. Coba kata kunci lain.";
      list.appendChild(p);
    }
  }

  fetch("warung.json")
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(render)
    .catch(function () { render(DEFAULT); });
})();
