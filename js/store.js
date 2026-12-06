// 保存まわり：自動保存（IndexedDB）と、ファイルのダウンロード・読み込み
// IndexedDB が使えない環境（プライベートブラウズなど）では自動保存を止め、その旨を返す（黙って失敗しない）
(function (root) {
  const ES = root.ES = root.ES || {};
  const DB = 'embroidery-studio', STORE = 'kv';
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      if (!root.indexedDB) { reject(new Error('このブラウザでは自動保存（IndexedDB）が使えません')); return; }
      const rq = root.indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE);
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error || new Error('自動保存の準備に失敗しました'));
    });
    dbp.catch(() => { dbp = null; });
    return dbp;
  }
  async function put(key, value) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('保存が中断されました'));
    });
  }
  async function get(key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const rq = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      rq.onsuccess = () => resolve(rq.result); rq.onerror = () => reject(rq.error);
    });
  }
  async function del(key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
    });
  }
  // ファイルをダウンロードさせる
  function download(data, filename, type = 'application/octet-stream') {
    const blob = data instanceof Blob ? data : new Blob([data], { type });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  // ファイル選択ダイアログ
  function pickFile(accept) {
    return new Promise((resolve) => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept;
      inp.onchange = () => resolve(inp.files[0] || null); inp.click();
    });
  }
  const readText = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsText(f); });
  const readDataURL = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
  // ファイル名に使えない文字を除く
  const safeName = (s) => (s || 'design').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'design';

  ES.store = { put, get, del, download, pickFile, readText, readDataURL, safeName };
})(typeof window !== 'undefined' ? window : globalThis);
