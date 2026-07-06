const store = new Map();

// config
const MAX_FAILS = 3;
const LOCK_TIME_MS = 2 * 60 * 1000; // 2 minutes

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const path = url.pathname;

    // ---------------- HTML ----------------
    if (path === "/") {
      return new Response(htmlContent(), {
        headers: { "Content-Type": "text/html" }
      });
    }

    // ---------------- CREATE PIN ----------------
    if (path === "/api/create-pin") {
      const { pin } = await request.json();

      store.set("pin", pin);
      store.set("fails", 0);
      store.set("loggedIn", false);
      store.set("lockedUntil", 0);

      return json({ success: true, message: "PIN created" });
    }

    // ---------------- LOGIN PIN ----------------
    if (path === "/api/login-pin") {
      const { pin } = await request.json();

      const saved = store.get("pin");
      let fails = store.get("fails") || 0;
      let lockedUntil = store.get("lockedUntil") || 0;

      const now = Date.now();

      // 🔒 CHECK LOCK
      if (now < lockedUntil) {
        return json({
          success: false,
          error: "pin.lock",
          message: "Too many failed attempts",
          retry_minutes: Math.floor((lockedUntil - now) / 60000),
          retry_seconds: Math.ceil(((lockedUntil - now) % 60000) / 1000)
        });
      }

      // ✅ SUCCESS
      if (pin === saved) {
        store.set("fails", 0);
        store.set("loggedIn", true);

        return json({
          success: true,
          message: "Access granted"
        });
      }

      // ❌ WRONG PIN
      fails++;
      store.set("fails", fails);

      // ⛔ LOCK SYSTEM
      if (fails >= MAX_FAILS) {
        store.set("lockedUntil", now + LOCK_TIME_MS);

        return json({
          success: false,
          error: "pin.lockout",
          message: "Too many failed attempts",
          retry_minutes: 2,
          retry_seconds: 0
        });
      }

      return json({
        success: false,
        message: "Wrong PIN",
        attempts_left: MAX_FAILS - fails
      });
    }

    // ---------------- GENERATE SHORT LINK ----------------
    if (path === "/api/generate") {
      const now = Date.now();
      const lockedUntil = store.get("lockedUntil") || 0;

      if (now < lockedUntil) {
        return json({
          success: false,
          error: "pin.lock",
          message: "System locked",
          retry_minutes: Math.floor((lockedUntil - now) / 60000),
          retry_seconds: Math.ceil(((lockedUntil - now) % 60000) / 1000)
        });
      }

      if (!store.get("loggedIn")) {
        return json({ success: false, error: "PIN required" });
      }

      const { url: longUrl } = await request.json();

      const short = await shortenIsGd(longUrl);

      return json({
        success: true,
        longUrl,
        shortUrl: short
      });
    }

    return new Response("Not found", { status: 404 });
  }
};

// ---------------- IS.GD SHORTENER ----------------
async function shortenIsGd(longUrl) {
  const api = `https://is.gd/create.php?format=simple&url=${encodeURIComponent(longUrl)}`;
  const res = await fetch(api);
  return await res.text();
}

// ---------------- JSON ----------------
function json(obj) {
  return new Response(JSON.stringify(obj), {
    headers: { "Content-Type": "application/json" }
  });
}

// ---------------- HTML ----------------
function htmlContent() {
return `

<!DOCTYPE html>
<html>
<head>
  <title>PIN Lock + URL Shortener</title>
</head>

<body style="font-family:Arial;background:#0f0f0f;color:white;text-align:center;">

<h2>🔐 PIN LOCK SYSTEM</h2>

<h3>Create PIN</h3>
<input id="newPin" placeholder="Enter new PIN" />
<button onclick="createPin()">Create PIN</button>

<h3>Login PIN</h3>
<input id="loginPin" placeholder="Enter PIN" />
<button onclick="loginPin()">Login</button>

<hr>

<h3>Generate Short Link (is.gd)</h3>
<input id="longUrl" placeholder="Enter long URL" style="width:300px;" />
<button onclick="generate()">Generate</button>

<pre id="output" style="text-align:left;background:#222;padding:10px;margin:20px;"></pre>

<script>

function showLock(data) {
  const out = document.getElementById("output");

  if (data.error === "pin.lock" || data.error === "pin.lockout") {
    out.textContent =
      "⛔ SYSTEM LOCKED\\n" +
      "Try again in: " +
      data.retry_minutes + " min " +
      data.retry_seconds + " sec";
  } else {
    out.textContent = JSON.stringify(data, null, 2);
  }
}

async function createPin() {
  const pin = document.getElementById("newPin").value;

  const res = await fetch("/api/create-pin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin })
  });

  const data = await res.json();
  document.getElementById("output").textContent =
    JSON.stringify(data, null, 2);
}

async function loginPin() {
  const pin = document.getElementById("loginPin").value;

  const res = await fetch("/api/login-pin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pin })
  });

  const data = await res.json();
  showLock(data);
}

async function generate() {
  const url = document.getElementById("longUrl").value;

  const res = await fetch("/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url })
  });

  const data = await res.json();
  showLock(data);
}

</script>

</body>
</html>

`;
}
