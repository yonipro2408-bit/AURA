import { SUPABASE_URL, SUPABASE_KEY, GOOGLE_LOGIN } from "../config.js";

const app = document.getElementById("app");
const $ = (s) => app.querySelector(s);
const home = location.origin + location.pathname;
let db, session, profile, recovering = false;

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PAGES = {
  today:   ["היום", "M3 11l9-8 9 8M5 10v10h14V10"],
  week:    ["השבוע", "M4 6h16v15H4zM4 10h16M8 3v5M16 3v5"],
  chat:    ["העוזר", "M4 5h16v11H9l-5 4z"],
  tasks:   ["משימות", "M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1"],
  profile: ["פרופיל", "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1-4 4-6 8-6s7 2 8 6"],
};
const PLANNED = {
  week:  ["תצוגה שבועית", "שבעה ימים במבט אחד, עם התראה על ימים עמוסים."],
  chat:  ["העוזר האישי", "שיחה חופשית בעברית, שמוסיפה ומעדכנת משימות ביומן."],
  tasks: ["כל המשימות", "הוספה, עריכה, דחייה וסימון של משימות."],
  today: ["התכנון היומי", "המשימות של היום, לפי שעה ועדיפות."],
};

function errorText(e) {
  const m = e?.message || "";
  if (/invalid login/i.test(m)) return "כתובת המייל או הסיסמה שגויים.";
  if (/not confirmed/i.test(m)) return "צריך לאשר את כתובת המייל לפני הכניסה.";
  if (/already registered/i.test(m)) return "כבר קיים חשבון עם כתובת המייל הזו.";
  if (/rate limit|security purposes/i.test(m)) return "היו יותר מדי ניסיונות. כדאי לחכות דקה ולנסות שוב.";
  if (/password/i.test(m)) return "הסיסמה לא מתאימה. נדרשים לפחות 8 תווים, ושונה מהקודמת.";
  if (/fetch|network/i.test(m)) return "אין חיבור לשרת. כדאי לבדוק את האינטרנט ולנסות שוב.";
  return "משהו השתבש. כדאי לנסות שוב.";
}
function say(text, isError = false) {
  const el = $(".msg");
  if (el) { el.textContent = text; el.classList.toggle("error", isError); }
}
async function run(button, action) {
  button.disabled = true; say("רק רגע…");
  try { await action(); }
  catch (e) { console.error(e); say(errorText(e), true); }
  finally { button.disabled = false; }
}
const check = ({ data, error }) => { if (error) throw error; return data; };
const centered = (html) => { app.innerHTML = `<main class="center"><img class="logo" src="assets/logo.png" alt="AURA">${html}</main>`; };

function authScreen(mode = "login") {
  const T = { login: ["כניסה", "כניסה"], signup: ["יצירת חשבון", "הרשמה"], reset: ["איפוס סיסמה", "שליחת קישור"] }[mode];
  centered(`<div class="card"><h1>${T[0]}</h1>
    <form><label for="email">מייל</label><input id="email" type="email" autocomplete="email" dir="ltr" required>
    ${mode === "reset" ? "" : `<label for="pw">סיסמה</label><input id="pw" type="password" dir="ltr" minlength="${mode === "signup" ? 8 : 1}" autocomplete="${mode === "signup" ? "new-password" : "current-password"}" required>`}
    <button>${T[1]}</button></form>
    ${GOOGLE_LOGIN && mode !== "reset" ? `<button id="google" class="secondary wide">המשך עם Google</button>` : ""}
    <p class="msg" role="status"></p>
    <div class="row">${mode === "login"
      ? `<button class="link" data-go="signup">יצירת חשבון</button><button class="link" data-go="reset">שכחתי סיסמה</button>`
      : `<button class="link" data-go="login">חזרה לכניסה</button>`}</div></div>`);
  app.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => authScreen(b.dataset.go)));
  $("#google")?.addEventListener("click", (e) => run(e.currentTarget, async () =>
    check(await db.auth.signInWithOAuth({ provider: "google", options: { redirectTo: home } }))));
  $("form").onsubmit = (e) => {
    e.preventDefault();
    const email = $("#email").value.trim(), password = $("#pw")?.value;
    run($("form button"), async () => {
      if (mode === "login") check(await db.auth.signInWithPassword({ email, password }));
      else if (mode === "signup") {
        const data = check(await db.auth.signUp({ email, password, options: { emailRedirectTo: home } }));
        if (!data.session) say("שלחנו מייל לאישור. אחרי לחיצה על הקישור אפשר להיכנס.");
      } else {
        check(await db.auth.resetPasswordForEmail(email, { redirectTo: home }));
        say("אם קיים חשבון עם הכתובת הזו, נשלח אליה קישור לאיפוס.");
      }
    });
  };
}

function newPasswordScreen() {
  centered(`<div class="card"><h1>סיסמה חדשה</h1><form>
    <label for="pw">סיסמה (לפחות 8 תווים)</label><input id="pw" type="password" dir="ltr" minlength="8" autocomplete="new-password" required>
    <button>שמירה</button></form><p class="msg" role="status"></p></div>`);
  $("form").onsubmit = (e) => {
    e.preventDefault();
    run($("form button"), async () => {
      check(await db.auth.updateUser({ password: $("#pw").value }));
      recovering = false; await render();
    });
  };
}

function greeting() {
  const h = new Date().getHours();
  return h >= 5 && h < 12 ? "בוקר טוב" : h >= 12 && h < 17 ? "צהריים טובים" : h >= 17 && h < 22 ? "ערב טוב" : "לילה טוב";
}
function hebrewDate() {
  const now = new Date();
  const civil = new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long" }).format(now);
  const jewish = new Intl.DateTimeFormat("he-IL-u-ca-hebrew", { day: "numeric", month: "long" }).format(now);
  return `${civil} · ${jewish}`;
}

function page() {
  const key = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : "today";
  const links = Object.entries(PAGES).map(([k, [name, d]]) =>
    `<a href="#${k}" class="${k === "chat" ? "ai" : ""}" ${k === key ? 'aria-current="page"' : ""}><span class="i">${icon(d)}</span>${name}</a>`).join("");
  app.innerHTML = `<div class="shell"><nav aria-label="ניווט ראשי"><img src="assets/logo.png" alt="AURA">${links}</nav><main></main></div>`;
  const main = $("main");
  if (key === "profile") return profilePage(main);
  const [title, text] = PLANNED[key];
  main.innerHTML = `${key === "today" ? `<h1 id="hello"></h1><p class="muted">${hebrewDate()}</p>` : `<h1>${PAGES[key][0]}</h1>`}
    <div class="card empty"><img src="assets/empty.png" alt=""><br><span class="tag">בפיתוח</span>
    <h2>${title}</h2><p class="muted">${text}</p></div>`;
  const hello = $("#hello");
  if (hello) hello.textContent = greeting() + (profile.display_name ? `, ${profile.display_name}` : "");
}

function profilePage(main) {
  main.innerHTML = `<h1>פרופיל והגדרות</h1><p class="muted" id="mail" dir="ltr" style="text-align:right"></p>
    <div class="card"><form><label for="name">איך לקרוא לך?</label><input id="name" maxlength="40" autocomplete="given-name">
    <label for="form">צורת פנייה</label><select id="form"><option value="neutral">ניטרלית</option><option value="female">לשון נקבה</option><option value="male">לשון זכר</option></select>
    <label><input type="checkbox" id="learn" style="width:auto;min-height:0"> לאפשר ל־AURA ללמוד מההרגלים שלי</label>
    <button class="wide">שמירה</button></form><p class="msg" role="status"></p></div>
    <button id="forget" class="secondary wide">מחיקת היסטוריית הלמידה</button>
    <button id="out" class="secondary wide">יציאה מהחשבון</button>`;
  $("#mail").textContent = session.user.email;
  $("#name").value = profile.display_name || "";
  $("#form").value = profile.address_form;
  $("#learn").checked = profile.learning_enabled;
  $("form").onsubmit = (e) => {
    e.preventDefault();
    run($("form button"), async () => {
      const changes = { display_name: $("#name").value.trim() || null, address_form: $("#form").value, learning_enabled: $("#learn").checked };
      profile = check(await db.from("profiles").update(changes).eq("id", session.user.id).select().single());
      say("נשמר.");
    });
  };
  $("#forget").onclick = (e) => {
    if (!confirm("למחוק את כל היסטוריית הלמידה? אי אפשר לבטל את הפעולה.")) return;
    run(e.currentTarget, async () => {
      check(await db.from("task_events").delete().eq("user_id", session.user.id));
      say("ההיסטוריה נמחקה.");
    });
  };
  $("#out").onclick = (e) => run(e.currentTarget, async () => check(await db.auth.signOut()));
}

async function render() {
  if (recovering) return newPasswordScreen();
  if (!session) return authScreen();
  try {
    if (profile?.id !== session.user.id)
      profile = check(await db.from("profiles").select().eq("id", session.user.id).single());
    page();
  } catch (e) {
    console.error(e);
    centered(`<div class="card"><h2>לא הצלחנו לטעון את החשבון</h2><p>${errorText(e)}</p>
      <button id="retry" class="wide">לנסות שוב</button><button id="out" class="link wide">יציאה</button></div>`);
    $("#retry").onclick = render;
    $("#out").onclick = () => db.auth.signOut();
  }
}

async function start() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return centered(`<div class="card"><h2>נשאר לחבר את מסד הנתונים</h2><p>יש למלא את שני הערכים בקובץ <bdi>config.js</bdi> לפי ההוראות בקובץ <bdi>README.md</bdi>.</p></div>`);
  }
  try {
    const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
    db = createClient(SUPABASE_URL, SUPABASE_KEY);
  } catch (e) {
    console.error(e);
    return centered(`<div class="card"><p>${errorText({ message: "network" })}</p></div>`);
  }
  addEventListener("hashchange", () => { if (session && !recovering) render(); });
  db.auth.onAuthStateChange((event, s) => {
    const changed = s?.user.id !== session?.user.id;
    session = s;
    if (event === "PASSWORD_RECOVERY") recovering = true;
    if (!s) { profile = null; recovering = false; }
    // Deferred: calling the database inside this callback can deadlock supabase-js.
    if (changed || event === "INITIAL_SESSION" || event === "PASSWORD_RECOVERY") setTimeout(render);
  });
}
start();
