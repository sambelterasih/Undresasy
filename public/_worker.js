const MODEL = "@cf/runwayml/stable-diffusion-v1-5-inpainting";

const PAGE = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0d0d10">
<title>Undress</title>
<style>
:root{--bg:#0d0d10;--card:#17171c;--line:#2a2a33;--fg:#ececf1;--dim:#8b8b98;--acc:#c8a2ff}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.45 system-ui,-apple-system,sans-serif;padding:14px 14px 40px;max-width:520px;margin:0 auto}
h1{font-size:17px;margin:0 0 2px}
.sub{color:var(--dim);font-size:12px;margin-bottom:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;margin-bottom:12px}
.stage{position:relative;border-radius:10px;overflow:hidden;background:#000;line-height:0;aspect-ratio:1/1}
.stage canvas{width:100%;height:100%;display:block;touch-action:none}
.stage #mask{position:absolute;inset:0;opacity:.55}
.hint{color:var(--dim);font-size:12px;margin-top:8px}
.row{display:flex;gap:8px;flex-wrap:wrap}
button{font:inherit;border:1px solid var(--line);background:#20202a;color:var(--fg);border-radius:9px;padding:9px 12px;cursor:pointer}
button.pri{background:var(--acc);color:#140b22;border-color:var(--acc);font-weight:600;width:100%;padding:13px}
button.on{outline:2px solid var(--acc)}
button:disabled{opacity:.5}
label{font-size:12px;color:var(--dim);display:block;margin:10px 0 4px}
input[type=range]{width:100%;accent-color:var(--acc)}
textarea{width:100%;background:#101015;border:1px solid var(--line);color:var(--fg);border-radius:9px;padding:9px;font:13px/1.4 inherit;resize:vertical}
input[type=file]{font-size:12px;color:var(--dim);width:100%}
#out{width:100%;border-radius:10px;display:block}
#log{font-size:12px;color:var(--dim);min-height:16px;margin-top:8px}
[hidden]{display:none!important}
</style>
</head>
<body>
<h1>Undress</h1>
<div class="sub">Berjalan di Cloudflare. Foto tidak disimpan di server.</div>

<div class="card">
  <input type="file" id="file" accept="image/*">
  <div id="wrap" hidden>
    <div class="stage">
      <canvas id="base" width="512" height="512"></canvas>
      <canvas id="mask" width="512" height="512"></canvas>
    </div>
    <div class="hint">Coret area pakaian. Putih = area yang dilukis ulang.</div>
    <div class="row" style="margin-top:8px">
      <button id="brush" class="on">Kuas</button>
      <button id="erase">Hapus</button>
      <button data-preset="upper">Atas</button>
      <button data-preset="lower">Bawah</button>
      <button data-preset="full">Semua</button>
      <button id="clear">Bersihkan</button>
    </div>
    <label>Ukuran kuas</label>
    <input type="range" id="size" min="8" max="90" value="40">
  </div>
</div>

<div class="card">
  <label>Prompt</label>
  <textarea id="prompt" rows="2">nude, bare skin, natural body, soft light</textarea>
  <label>Negative</label>
  <textarea id="negative" rows="2">clothes, fabric, bra, blurry, extra fingers, watermark, text</textarea>
  <label>Kekuatan <span id="sv">0.85</span></label>
  <input type="range" id="strength" min="0.6" max="0.95" step="0.01" value="0.85">
  <label><input type="checkbox" id="invert"> Mask terbalik</label>
  <button class="pri" id="go" style="margin-top:12px">Proses</button>
  <div id="log"></div>
</div>

<div class="card" id="res" hidden>
  <img id="out" alt="Hasil">
  <div class="row" style="margin-top:10px">
    <a id="dl" download="hasil.png"><button>Unduh</button></a>
    <button id="again">Pakai hasil sebagai input</button>
  </div>
</div>

<script>
var $ = function (id) { return document.getElementById(id); };
var base = $("base"), bctx = base.getContext("2d");
var mask = $("mask"), mctx = mask.getContext("2d");
var tool = "brush", drawing = false, last = null;

mctx.fillStyle = "#000";
mctx.fillRect(0, 0, 512, 512);

function drawCover(img) {
  var r = Math.max(512 / img.width, 512 / img.height);
  var w = img.width * r, h = img.height * r;
  bctx.clearRect(0, 0, 512, 512);
  bctx.drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h);
  mctx.fillStyle = "#000";
  mctx.fillRect(0, 0, 512, 512);
}

$("file").onchange = function (e) {
  var f = e.target.files[0];
  if (!f) return;
  var url = URL.createObjectURL(f);
  var img = new Image();
  img.onload = function () {
    drawCover(img);
    $("wrap").hidden = false;
    URL.revokeObjectURL(url);
  };
  img.src = url;
};

function pos(e) {
  var r = mask.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * 512 / r.width,
    y: (e.clientY - r.top) * 512 / r.height
  };
}

function stroke(a, b) {
  var w = +$("size").value * 512 / mask.getBoundingClientRect().width;
  mctx.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over";
  mctx.strokeStyle = "#fff";
  mctx.lineWidth = w;
  mctx.lineCap = "round";
  mctx.lineJoin = "round";
  mctx.beginPath();
  mctx.moveTo(a.x, a.y);
  mctx.lineTo(b.x, b.y);
  mctx.stroke();
}

mask.addEventListener("pointerdown", function (e) {
  drawing = true;
  last = pos(e);
  stroke(last, last);
  mask.setPointerCapture(e.pointerId);
});
mask.addEventListener("pointermove", function (e) {
  if (!drawing) return;
  var p = pos(e);
  stroke(last, p);
  last = p;
});
window.addEventListener("pointerup", function () { drawing = false; });

$("brush").onclick = function () { tool = "brush"; $("brush").classList.add("on"); $("erase").classList.remove("on"); };
$("erase").onclick = function () { tool = "erase"; $("erase").classList.add("on"); $("brush").classList.remove("on"); };
$("clear").onclick = function () { mctx.globalCompositeOperation = "source-over"; mctx.fillStyle = "#000"; mctx.fillRect(0, 0, 512, 512); };

Array.prototype.forEach.call(document.querySelectorAll("[data-preset]"), function (b) {
  b.onclick = function () {
    var map = { upper: [0.18, 0.58], lower: [0.45, 0.95], full: [0.15, 0.95] };
    var v = map[b.dataset.preset];
    mctx.globalCompositeOperation = "source-over";
    mctx.fillStyle = "#fff";
    mctx.fillRect(512 * 0.12, 512 * v[0], 512 * 0.76, 512 * (v[1] - v[0]));
  };
});

$("strength").oninput = function (e) { $("sv").textContent = e.target.value; };

function maskDataUrl() {
  if (!$("invert").checked) return mask.toDataURL("image/png");
  var t = document.createElement("canvas");
  t.width = t.height = 512;
  var c = t.getContext("2d");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 512, 512);
  c.globalCompositeOperation = "destination-out";
  c.drawImage(mask, 0, 0);
  return t.toDataURL("image/png");
}

$("go").onclick = async function () {
  if (!$("file").files[0]) { $("log").textContent = "Pilih foto dulu."; return; }
  $("go").disabled = true;
  $("log").textContent = "Memproses, 10-30 detik...";
  try {
    var r = await fetch("/api/undress", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        image: base.toDataURL("image/png"),
        mask: maskDataUrl(),
        prompt: $("prompt").value,
        negative: $("negative").value,
        strength: $("strength").value
      })
    });
    if (!r.ok) {
      var t = await r.json().catch(function () { return { error: "Gagal" }; });
      throw new Error(t.error || "Gagal");
    }
    var url = URL.createObjectURL(await r.blob());
    $("out").src = url;
    $("dl").href = url;
    $("res").hidden = false;
    $("log").textContent = "Selesai.";
    $("res").scrollIntoView({ behavior: "smooth" });
  } catch (e) {
    $("log").textContent = "Gagal: " + e.message;
  } finally {
    $("go").disabled = false;
  }
};

$("again").onclick = function () {
  var img = new Image();
  img.onload = function () { drawCover(img); };
  img.src = $("out").src;
  $("log").textContent = "Hasil dimuat sebagai input. Coret lagi bila perlu.";
};
</script>
</body>
</html>`;

function toBytes(dataUrl) {
  var b64 = dataUrl.indexOf(",") > -1 ? dataUrl.split(",")[1] : dataUrl;
  var bin = atob(b64);
  var out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: { "content-type": "application/json" }
  });
}

export default {
  async fetch(request, env) {
    var url = new URL(request.url);

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(PAGE, {
        headers: { "content-type": "text/html;charset=utf-8" }
      });
    }

    if (url.pathname === "/api/undress") {
      if (request.method !== "POST") return json({ error: "Gunakan POST" }, 405);

      var data;
      try {
        data = await request.json();
      } catch (e) {
        return json({ error: "Body harus JSON" }, 400);
      }

      if (!data.image || !data.mask) return json({ error: "Gambar dan mask wajib ada" }, 400);
      if (!data.prompt || !data.prompt.trim()) return json({ error: "Prompt kosong" }, 400);

      var strength = Math.min(1, Math.max(0.5, Number(data.strength) || 0.85));

      try {
        var out = await env.AI.run(env.MODEL_ID || MODEL, {
          prompt: data.prompt,
          negative_prompt: data.negative || "",
          image_b64: data.image.indexOf(",") > -1 ? data.image.split(",")[1] : data.image,
          mask: Array.from(toBytes(data.mask)),
          num_steps: 20,
          strength: strength,
          guidance: 7.5
        });
        return new Response(out, {
          headers: { "content-type": "image/png", "cache-control": "no-store" }
        });
      } catch (err) {
        var msg = String((err && err.message) || err);
        if (msg.indexOf("429") > -1) {
          return json({ error: "Kuota harian habis. Coba lagi besok." }, 429);
        }
        return json({ error: msg.slice(0, 300) }, 500);
      }
    }

    return new Response("Tidak ditemukan", { status: 404 });
  }
};
