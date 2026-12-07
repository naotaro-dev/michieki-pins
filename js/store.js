// 保存先の切り替え層。Firebase（家族共有）と、設定がないときの「お試しモード」（この端末だけ）を同じ形で扱う。
//
// 使い方
//   const store = await createStore(firebaseConfig)
//   store.mode            "firebase" | "local"
//   store.createGroup(name, nick, pass) -> gid
//   store.joinGroup(gid, nick, pass)    -> true / false（あいことば違い）
//   store.isMember(gid)                 -> true / false
//   store.open(gid, {onStamps, onHistory, onMembers, onGroup, onError}) -> close()
//   store.apply(gid, changes, kind)     changes: [{sid, name, before, after}]  after=null で「済」を外す
//   store.leave(gid)

const FB = "https://www.gstatic.com/firebasejs/10.12.2/";

export function normalizePass(p) {
  return String(p || "").normalize("NFKC").trim().toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60)); // カタカナ→ひらがな
}

export async function passKey(gid, pass) {
  const data = new TextEncoder().encode(gid + ":" + normalizePass(pass));
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

function newId(n = 12) {
  const a = "abcdefghijkmnpqrstuvwxyz23456789";
  const r = crypto.getRandomValues(new Uint8Array(n));
  return [...r].map(x => a[x % a.length]).join("");
}

export async function createStore(config) {
  if (config && config.apiKey && config.projectId) {
    try { return await firebaseStore(config); }
    catch (e) { console.error("Firebase init failed", e); throw e; }
  }
  return localStore();
}

/* ---------------- Firebase ---------------- */
async function firebaseStore(config) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(FB + "firebase-app.js"),
    import(FB + "firebase-auth.js"),
    import(FB + "firebase-firestore.js"),
  ]);
  const app = initializeApp(config);
  const auth = A.getAuth(app);
  let db;
  try {
    db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch (e) { db = F.getFirestore(app); }

  const user = await new Promise((res, rej) => {
    const off = A.onAuthStateChanged(auth, u => { if (u) { off(); res(u); } }, rej);
    A.signInAnonymously(auth).catch(rej);
  });
  const uid = user.uid;
  let myNick = "";

  const g = gid => F.doc(db, "groups", gid);

  async function isMember(gid) {
    try {
      const m = await F.getDoc(F.doc(db, "groups", gid, "members", uid));
      if (m.exists()) { myNick = m.data().nick || ""; return true; }
      return false;
    } catch (e) { return false; }
  }

  async function createGroup(name, nick, pass) {
    const gid = newId();
    const key = await passKey(gid, pass);
    const b = F.writeBatch(db);
    b.set(g(gid), { name, createdBy: uid, createdAt: F.serverTimestamp() });
    b.set(F.doc(db, "groups", gid, "keys", key), {});
    b.set(F.doc(db, "groups", gid, "members", uid), { nick, key, joinedAt: F.serverTimestamp() });
    await b.commit();
    myNick = nick;
    return gid;
  }

  async function joinGroup(gid, nick, pass) {
    if (await isMember(gid)) {
      if (nick && nick !== myNick) { await F.updateDoc(F.doc(db, "groups", gid, "members", uid), { nick }); myNick = nick; }
      return true;
    }
    const key = await passKey(gid, pass);
    try {
      await F.setDoc(F.doc(db, "groups", gid, "members", uid), { nick, key, joinedAt: F.serverTimestamp() });
      myNick = nick;
      return true;
    } catch (e) {
      if (e && e.code === "permission-denied") return false;
      throw e;
    }
  }

  function open(gid, h) {
    const offs = [];
    const err = e => h.onError && h.onError(e);
    offs.push(F.onSnapshot(g(gid), s => h.onGroup && h.onGroup(s.exists() ? s.data() : null), err));
    // includeMetadataChanges：中身が同じでも「サーバーと照合できた（fromCache: false）」を受け取るため
    let first = true;
    offs.push(F.onSnapshot(F.collection(db, "groups", gid, "stamps"), { includeMetadataChanges: true }, s => {
      const meta = { fromCache: s.metadata.fromCache, pending: s.metadata.hasPendingWrites };
      if (!first && !s.docChanges().length) { h.onSync && h.onSync(meta); return; }  // 状態表示だけ更新
      first = false;
      const m = {};
      s.forEach(d => { m[d.id] = d.data().date ?? ""; });
      h.onStamps(m, meta);
    }, err));
    offs.push(F.onSnapshot(F.query(F.collection(db, "groups", gid, "history"), F.orderBy("at", "desc"), F.limit(300)), s => {
      const list = s.docs.map(d => {
        const x = d.data({ serverTimestamps: "estimate" });
        return { id: d.id, ...x, at: x.at && x.at.toMillis ? x.at.toMillis() : Date.now() };
      });
      h.onHistory && h.onHistory(list);
    }, err));
    offs.push(F.onSnapshot(F.collection(db, "groups", gid, "members"), s => {
      const m = {};
      s.forEach(d => { m[d.id] = d.data().nick || "メンバー"; });
      if (m[uid]) myNick = m[uid];
      h.onMembers && h.onMembers(m);
    }, err));
    return () => offs.forEach(f => f());
  }

  async function apply(gid, changes, kind) {
    if (!changes.length) return;
    const b = F.writeBatch(db);
    for (const c of changes) {
      const ref = F.doc(db, "groups", gid, "stamps", String(c.sid));
      if (c.after === null) b.delete(ref);
      else b.set(ref, { date: c.after, by: uid, at: F.serverTimestamp() });
      b.set(F.doc(F.collection(db, "groups", gid, "history")), {
        sid: String(c.sid), name: c.name, before: c.before ?? null, after: c.after ?? null,
        kind, by: uid, nick: myNick, at: F.serverTimestamp(),
      });
    }
    await b.commit();
  }

  async function leave(gid) {
    await F.deleteDoc(F.doc(db, "groups", gid, "members", uid));
  }

  return { mode: "firebase", uid, isMember, createGroup, joinGroup, open, apply, leave };
}

/* ---------------- お試しモード（この端末だけ） ---------------- */
function localStore() {
  const K = "michieki-local-v1";
  const load = () => { try { return JSON.parse(localStorage.getItem(K) || "null") || { groups: {} }; } catch (e) { return { groups: {} }; } };
  const save = s => { try { localStorage.setItem(K, JSON.stringify(s)); } catch (e) {} };
  const uid = "local";
  let listeners = [];
  const emit = () => listeners.forEach(f => f());

  async function isMember(gid) { return !!load().groups[gid]; }
  async function createGroup(name, nick, pass) {
    const s = load(); const gid = newId();
    s.groups[gid] = { name, key: await passKey(gid, pass), nick, stamps: {}, history: [] };
    save(s); return gid;
  }
  async function joinGroup(gid, nick, pass) {
    const s = load(); const G = s.groups[gid]; if (!G) return false;
    if (G.key !== await passKey(gid, pass)) return false;
    G.nick = nick || G.nick; save(s); return true;
  }
  function open(gid, h) {
    const f = () => {
      const G = load().groups[gid]; if (!G) return;
      h.onGroup && h.onGroup({ name: G.name });
      h.onStamps({ ...G.stamps }, { fromCache: false, pending: false });
      h.onHistory && h.onHistory([...G.history].sort((a, b) => b.at - a.at).slice(0, 300));
      h.onMembers && h.onMembers({ [uid]: G.nick || "わたし" });
    };
    listeners.push(f); setTimeout(f, 0);
    return () => { listeners = listeners.filter(x => x !== f); };
  }
  async function apply(gid, changes, kind) {
    const s = load(); const G = s.groups[gid]; if (!G) return;
    let t = Date.now();
    for (const c of changes) {
      if (c.after === null) delete G.stamps[c.sid]; else G.stamps[c.sid] = c.after;
      G.history.push({ id: newId(), sid: String(c.sid), name: c.name, before: c.before ?? null, after: c.after ?? null, kind, by: uid, nick: G.nick, at: t++ });
    }
    save(s); emit();
  }
  async function leave(gid) { /* お試しモードでは記録を残す（招待コード＋あいことばで戻れる） */ }
  return { mode: "local", uid, isMember, createGroup, joinGroup, open, apply, leave };
}
