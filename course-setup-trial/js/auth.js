/* Sign-in (Dania 2026-11-28): the same Firebase project and accounts as the current TAMA (tama-848ff, email + password,
   email confirmation, password reset). Who gets in:
   - a confirmed @kau.edu.sa email (not stu.kau.edu.sa): free trial until the end of 30 September 2027, Riyadh time;
   - anyone else: only if the owner added them (Firestore subscribers/<email>). The check is TAMA's: the database lets
     the user read keys/app only when its own rules allow them.
   Course data (Dania 2026-12-14): kept in the browser AND, as a backup, in the person's own userdata/<uid> in Firestore
   (js/cloud.js), which only they can read or write. On this computer (localhost) the sign-in is skipped for the
   tests unless the address has ?gate=1.
   Locked copy (Dania 2026-12-05): the published test link holds the page code only as the scrambled file app.locked.json
   (made by tools/lock_site.py). It opens with TAMA's key (keys/app, field k), which the database gives only to allowed,
   signed-in users, so without an allowed sign-in the code cannot be read.
   Users list (Dania 2026-12-07): each time a signed-in person opens TAMA, their own Firestore doc users/<uid> is updated
   (email, confirmed or not, signed-up date, last opened, access) so the owner sees the list on the Users (admin) page
   (js/admin.js). Only sign-in information: never course data. The database rules let each person write only their own doc
   and let only the owner read the list. */
const KAU_TRIAL_END = Date.parse("2027-09-30T21:00:00Z");   // 1 October 2027, 00:00 in Riyadh
const isKau = (e) => /@kau\.edu\.sa$/i.test((e || "").trim());
const ADMIN_EMAIL = "dsabbahi@kau.edu.sa";   // TAMA's owner: the only one who sees the Users (admin) page
const LOCKED = !!document.querySelector('meta[name="tama-locked"]');
const onThisComputer = ["localhost", "127.0.0.1"].includes(location.hostname);
const local = onThisComputer && !new URLSearchParams(location.search).has("gate") && !new URLSearchParams(location.search).has("emu");
// tests on this computer only: ?emu=1 uses Firebase's practice servers (emulators) instead of the real database
const emu = onThisComputer && new URLSearchParams(location.search).has("emu");
const $ = (id) => document.getElementById(id);
const html = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function unlock(text) {
  document.body.classList.remove("locked");
  const g = $("gate"); if (g) g.hidden = true;
  const w = $("who-bar"); if (w) { w.hidden = !text; w.innerHTML = text || ""; const o = $("sign-out"); if (o) o.onclick = (e) => { e.preventDefault(); window.__tamaSignOut && window.__tamaSignOut(); }; }
  // Log out button in the top bar (Dania 2026-12-20): always visible while signed in, never cut off like the old link
  const lo = $("btn-logout"); if (lo) { lo.hidden = !text || !window.__tamaSignOut; lo.onclick = (e) => window.__tamaSignOut && window.__tamaSignOut(e); }
  // Change password (Dania 2026-12-29): under the person's email at the bottom of the side menu, and in Settings > Your data
  const su = $("side-user"), me = window.TAMA_USER; if (su) { su.hidden = !me || !window.__tamaChangePw; if (me) { $("side-mail").textContent = me.email; $("side-mail").title = me.email; } $("btn-chpw").onclick = () => window.__tamaChangePw(); }
}
window.TAMA_AUTH = { isKau, KAU_TRIAL_END };

// open the locked code with TAMA's key and run each file in the same order as index.html lists them
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let opening = null;   // open only once, even if the sign-in check runs twice
function openCode(pw) { return opening || (opening = openOnce(pw).catch((e) => { opening = null; throw e; })); }
async function openOnce(pw) {
  const lk = await (await fetch("./app.locked.json?v=" + Date.now(), { cache: "no-store" })).json();
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(lk.salt), iterations: lk.iter }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(lk.iv) }, key, b64(lk.data));   // fails when the key is wrong
  const files = JSON.parse(await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"))).text());
  for (const [, code] of files) { const s = document.createElement("script"); s.textContent = code; document.body.appendChild(s); }
  document.dispatchEvent(new Event("DOMContentLoaded"));   // the pages start on this event, which has already passed
}

if (local) unlock("");
else {
  document.body.classList.add("locked");
  const box = $("gate");
  box.hidden = false;
  box.innerHTML = `<div class="gate-card">
    <div class="gate-band"><small>Teaching · Assessment · Measuring achievement</small><h1>TAMA</h1></div>
    <p class="gate-note">Sign in with your TAMA account. Your courses and marks are saved on this computer and in your own TAMA account, so they follow you to any computer. Only you can open them.</p>
    <div id="g-signin" class="gate-view" hidden>
      <div class="gate-tabs"><button type="button" id="g-tin" class="on">Sign in</button><button type="button" id="g-tnew">Create account</button></div>
      <label for="g-em">Email</label><input type="email" id="g-em" autocomplete="username" placeholder="name@kau.edu.sa">
      <label for="g-pw">Password</label><input type="password" id="g-pw" autocomplete="current-password">
      <p class="gate-muted" id="g-newnote" hidden>Free trial for KAU staff with an @kau.edu.sa email until 30 September 2027. We send a link to your email to confirm it is yours.</p>
      <button class="btn primary gate-go" id="g-auth" type="button">Sign in</button>
      <p class="gate-muted"><a href="#" id="g-forgot">Forgot password?</a></p>
    </div>
    <div id="g-verify" class="gate-view" hidden>
      <p>We sent a link to <b id="g-vmail"></b>. Open that email, click the link, then come back and press the button below. (Check the junk folder too.)</p>
      <button class="btn primary gate-go" id="g-checked" type="button">I clicked the link</button>
      <p class="gate-muted"><a href="#" id="g-resend">Send the email again</a> · <a href="#" class="g-out">Sign out</a></p>
    </div>
    <div id="g-nosub" class="gate-view" hidden>
      <p>You are signed in as <b id="g-nmail"></b>.</p><p id="g-nowhy"></p>
      <p class="gate-muted"><a href="#" id="g-recheck">Check again</a> · <a href="#" class="g-out">Sign out</a></p>
    </div>
    <div id="g-wait" class="gate-view"><p class="gate-muted">Checking your sign-in…</p></div>
    <div id="g-err" class="gate-err" hidden></div>
  </div>`;
  const VIEWS = ["g-signin", "g-verify", "g-nosub", "g-wait"];
  const show = (id) => VIEWS.forEach((v) => { $(v).hidden = v !== id; });
  const err = (t) => { $("g-err").textContent = t || ""; $("g-err").hidden = !t; };
  const MSG = { "auth/invalid-credential": "The email or password is not right.", "auth/wrong-password": "The email or password is not right.",
    "auth/user-not-found": "There is no account with this email yet. Choose “Create account”.", "auth/email-already-in-use": "This email already has an account. Choose “Sign in”.",
    "auth/weak-password": "Please use a password with at least 6 characters.", "auth/invalid-email": "Please check the email address.",
    "auth/too-many-requests": "Too many tries. Please wait a few minutes and try again.", "auth/network-request-failed": "No internet connection. Please check it and try again." };
  const say = (e) => MSG[e && e.code] || `Something went wrong (${(e && (e.code || e.message)) || "unknown"}).`;
  try {
    const F = await import("../vendor/firebase-bundle.js?v=2026122901");   // change the number when the bundle changes, so browsers fetch the new one
    const app = F.initializeApp({ apiKey: "AIzaSyDNdIsV1T3aH1slwelMF05RApnRI_pwecA", authDomain: "tama-848ff.firebaseapp.com",
      projectId: "tama-848ff", storageBucket: "tama-848ff.firebasestorage.app", messagingSenderId: "1091477469921", appId: "1:1091477469921:web:077855e2626d84e21515a0" });
    const auth = F.getAuth(app), db = F.getFirestore(app);
    if (emu) { F.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); F.connectFirestoreEmulator(db, "127.0.0.1", 8080); }
    window.TAMA_FB = { F, db, auth };   // for the Users (admin) page
    // keep this person's line of the users list up to date; never blocks or breaks the sign-in
    const note = (user, access) => {
      try {
        const created = user.metadata && user.metadata.creationTime ? new Date(user.metadata.creationTime).toISOString() : "";
        F.setDoc(F.doc(db, "users", user.uid), { email: user.email || "", verified: !!user.emailVerified, created, lastSignIn: F.serverTimestamp(), access }, { merge: true }).catch(() => {});
      } catch (e) { /* the list is only for the owner */ }
    };
    let creating = false, leaving = false;
    // Log out (Dania 2026-12-20): save everything first (this browser + the account copy), then sign out and show the sign-in page.
    // Logging out never deletes courses: they stay on this computer and in the account.
    const out = async (e) => {
      e && e.preventDefault && e.preventDefault();
      const app = document.body.classList.contains("locked") ? null : window.TAMA;   // on the sign-in page there is nothing to save
      if (app && !window.confirm("Log out of TAMA?\n\nYour courses stay saved on this computer and in your account. You can sign in again at any time.")) return;
      const lo = $("btn-logout"); if (lo) { lo.disabled = true; lo.textContent = "Logging out…"; }
      try {
        if (app && app.store && app.store.save) app.store.save();
        if (app && app.cloud && app.cloud.saveNow) await Promise.race([app.cloud.saveNow(), new Promise((r) => setTimeout(r, 8000))]);
      } catch (err) { /* the copy on this computer is already saved; the account copy catches up at the next sign-in */ }
      leaving = true; await F.signOut(auth); location.reload();
    };
    window.__tamaSignOut = out;
    // Change password (Dania 2026-12-29): the current password is checked first, then the new one is saved in Firebase.
    // TAMA never keeps or sees the passwords anywhere else. The person stays signed in here; other computers ask again.
    window.__tamaChangePw = () => {
      const user = auth.currentUser; if (!user || $("cp-dlg")) return;
      const d = document.createElement("dialog"); d.id = "cp-dlg"; d.className = "cp-dlg"; d.setAttribute("aria-labelledby", "cp-h");
      d.innerHTML = `<form class="gate-view" id="cp-form" novalidate>
        <h3 id="cp-h">Change password</h3>
        <p class="gate-muted">Your TAMA account: <b>${html(user.email)}</b></p>
        <input type="text" value="${html(user.email)}" autocomplete="username" readonly hidden>
        <label for="cp-old">Current password</label><input type="password" id="cp-old" autocomplete="current-password">
        <p class="gate-muted cp-forgot"><button type="button" class="cp-link" id="cp-forgot">I forgot my current password</button></p>
        <label for="cp-new">New password (at least 6 characters)</label><input type="password" id="cp-new" autocomplete="new-password">
        <label for="cp-new2">New password again</label><input type="password" id="cp-new2" autocomplete="new-password">
        <label class="cp-show"><input type="checkbox" id="cp-show"> Show the passwords</label>
        <div id="cp-err" class="gate-err" role="alert" hidden></div>
        <div class="cp-btns"><button type="button" class="btn" id="cp-cancel">Cancel</button><button type="submit" class="btn primary" id="cp-save">Change password</button></div>
      </form>`;
      document.body.appendChild(d);
      let busy = false;
      const bad = (t, id) => { $("cp-err").textContent = t || ""; $("cp-err").hidden = !t; if (id) $(id).focus(); };
      const setBusy = (b) => { busy = b; for (const id of ["cp-save", "cp-cancel", "cp-forgot"]) $(id).disabled = b; $("cp-save").textContent = b ? "Please wait…" : "Change password"; };
      const done = (title, text) => { busy = false; d.innerHTML = `<div class="gate-view"><h3 id="cp-h">${title}</h3><p>${text}</p><div class="cp-btns"><button type="button" class="btn primary" id="cp-ok">OK</button></div></div>`; $("cp-ok").onclick = () => d.close(); $("cp-ok").focus(); };
      d.addEventListener("cancel", (e) => { if (busy) e.preventDefault(); });
      d.addEventListener("keydown", (e) => { if (busy && e.key === "Escape") e.preventDefault(); });   // Chrome lets a second Esc close it otherwise
      d.addEventListener("close", () => d.remove());
      $("cp-cancel").onclick = () => d.close();
      $("cp-show").onchange = (e) => { for (const id of ["cp-old", "cp-new", "cp-new2"]) $(id).type = e.target.checked ? "text" : "password"; };
      $("cp-forgot").onclick = async () => {
        bad(""); setBusy(true);
        try { await F.sendPasswordResetEmail(auth, user.email); done("Check your email", `We sent a link to <b>${html(user.email)}</b>. Open it to choose a new password, then sign in to TAMA with the new one. (Check the junk folder too.)`); }
        catch (x) { if (d.isConnected) { setBusy(false); bad(say(x)); } }
      };
      $("cp-form").onsubmit = async (e) => {
        e.preventDefault(); if (busy) return; bad("");
        const old = $("cp-old").value, nw = $("cp-new").value;
        if (!old) return bad("Please type your current password.", "cp-old");
        if (nw.length < 6) return bad("The new password needs at least 6 characters.", "cp-new");
        if (nw !== $("cp-new2").value) return bad("The two new passwords are not the same.", "cp-new2");
        if (nw === old) return bad("The new password is the same as the current one. Please choose a different one.", "cp-new");
        setBusy(true);
        try {
          await F.reauthenticateWithCredential(user, F.EmailAuthProvider.credential(user.email, old));
          await F.updatePassword(user, nw);
          done("Password changed", "Use the new password the next time you sign in. You stay signed in here; TAMA will ask for the new password on your other computers.");
        } catch (x) {
          if (!d.isConnected) return;
          setBusy(false);
          if (/invalid-credential|wrong-password/.test((x && x.code) || "")) bad("The current password is not right.", "cp-old");
          else if (/user-token-expired|user-mismatch|user-not-found|requires-recent-login/.test((x && x.code) || "")) bad("Please log out, sign in again, and then change the password.");
          else if (/password-does-not-meet-requirements/.test((x && x.code) || "")) bad("This new password is too simple. Please use a longer one, with letters and numbers.", "cp-new");
          else bad(say(x));
        }
      };
      d.showModal(); $("cp-old").focus();
    };
    document.querySelectorAll(".g-out").forEach((a) => (a.onclick = out));
    async function after(user) {
      err("");
      if (!user && window.TAMA_USER && !document.body.classList.contains("locked")) {   // signed out while TAMA is open (password changed elsewhere, or logged out in another tab)
        if (leaving) return;   // Log out reloads by itself
        try { window.TAMA && window.TAMA.store && window.TAMA.store.save(); sessionStorage.setItem("tama_signed_out", "1"); } catch (e) { /* the page saves by itself too */ }
        location.reload(); return;
      }
      if (!user) {
        show("g-signin");
        try { if (sessionStorage.getItem("tama_signed_out")) { sessionStorage.removeItem("tama_signed_out"); err("You were signed out, for example because the password was changed. Please sign in again. Your courses are saved on this computer."); } } catch (e) { /* only a message */ }
        return;
      }
      if (!user.emailVerified) { note(user, "Email not confirmed yet"); $("g-vmail").textContent = user.email; show("g-verify"); return; }
      show("g-wait");
      const kau = isKau(user.email), now = Date.now();
      if (kau && now >= KAU_TRIAL_END) {
        note(user, "KAU trial ended");
        $("g-nmail").textContent = user.email; $("g-nowhy").textContent = "The free trial for KAU staff ended on 30 September 2027. Please contact the TAMA team to continue."; show("g-nosub"); return;
      }
      let allowed = false, k = null, reached = true;
      try { await user.getIdToken(true); const d = await F.getDoc(F.doc(db, "keys", "app")); allowed = d.exists(); k = allowed ? d.data().k : null; }
      catch (e) { allowed = false; reached = !/unavailable|network|offline/i.test(String((e && (e.code || e.message)) || "")); }
      if (!allowed && kau && !LOCKED) allowed = true;   // only the unlocked copy on this computer: a KAU email gets in without the database
      if (!allowed && LOCKED && !reached) { show("g-signin"); err("TAMA could not reach its sign-in database. Please check the internet connection and reload the page."); return; }
      if (allowed && LOCKED) {
        $("g-wait").innerHTML = '<p class="gate-muted">Opening TAMA…</p>';
        try { await openCode(k); } catch (e) { show("g-signin"); err("TAMA could not open. Please reload the page. If this keeps happening, tell the TAMA team."); return; }
      }
      if (reached) note(user, allowed ? (kau ? "KAU free trial" : "Subscriber") : "No access");
      if (allowed) {
        for (const id of ["nav-admin", "nav-reports"]) { const na = $(id); if (na) na.hidden = String(user.email).toLowerCase() !== ADMIN_EMAIL; }
        window.TAMA_USER = user;
        setTimeout(() => window.dispatchEvent(new Event("tama-signed-in")), 0);   // js/cloud.js starts the account copy
        unlock(`<span>${html(user.email)}${kau ? ` · <span class="who-trial">free trial until 30 Sep 2027</span>` : ""}</span>`);
      } else {
        $("g-nmail").textContent = user.email;
        $("g-nowhy").textContent = /@stu\.kau\.edu\.sa$/i.test(user.email) ? "TAMA is for KAU staff. Student emails (stu.kau.edu.sa) are not included." : "TAMA has a free trial for KAU staff with an @kau.edu.sa email. For other users, subscriptions will open soon.";
        show("g-nosub");
      }
    }
    F.onAuthStateChanged(auth, after);
    const setTab = (isNew) => { creating = isNew; $("g-tin").classList.toggle("on", !isNew); $("g-tnew").classList.toggle("on", isNew); $("g-newnote").hidden = !isNew; $("g-auth").textContent = isNew ? "Create account" : "Sign in"; $("g-pw").autocomplete = isNew ? "new-password" : "current-password"; err(""); };
    $("g-tin").onclick = () => setTab(false); $("g-tnew").onclick = () => setTab(true);
    $("g-auth").onclick = async () => {
      const em = $("g-em").value.trim(), pw = $("g-pw").value; err("");
      if (!em || !pw) { err("Please type your email and a password."); return; }
      $("g-auth").disabled = true;
      try { if (creating) { const c = await F.createUserWithEmailAndPassword(auth, em, pw); await F.sendEmailVerification(c.user); after(c.user); } else await F.signInWithEmailAndPassword(auth, em, pw); }
      catch (e) { err(say(e)); }
      $("g-auth").disabled = false;
    };
    $("g-pw").addEventListener("keydown", (e) => { if (e.key === "Enter") $("g-auth").click(); });
    $("g-checked").onclick = async () => { if (!auth.currentUser) return; await F.reload(auth.currentUser); if (!auth.currentUser.emailVerified) err("The email is not confirmed yet. Click the link in the email first."); else after(auth.currentUser); };
    $("g-resend").onclick = async (e) => { e.preventDefault(); try { await F.sendEmailVerification(auth.currentUser); err(""); $("g-resend").textContent = "Sent again"; } catch (x) { err(say(x)); } };
    $("g-forgot").onclick = async (e) => { e.preventDefault(); const em = $("g-em").value.trim(); if (!em) { err("Type your email first, then click “Forgot password?”."); return; }
      try { await F.sendPasswordResetEmail(auth, em); err(""); $("g-forgot").textContent = "Password email sent"; } catch (x) { err(say(x)); } };
    $("g-recheck").onclick = (e) => { e.preventDefault(); after(auth.currentUser); };
  } catch (e) {
    show("g-signin"); err("The sign-in could not load. Please check the internet connection and reload the page.");
  }
}
