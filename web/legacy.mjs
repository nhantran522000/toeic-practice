// Translates events written by the first version of the app, which used Vietnamese field names.
// Can be deleted once every device has opened the current version.
const TYPE = { tl: 'answer', nop: 'submit', dang: 'draft' };
const MODE = { de: 'exam', buoc: 'steps', lai: 'retry', on: 'review' };
const drop = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export function upgradeEvent(e) {
  if (!e || !(e.loai in TYPE)) return e;
  const type = TYPE[e.loai], b = e.buoc;
  return drop({
    id: e.id.replace(/^dang-/, 'draft-').replace(/^nop-/, 'submit-'),
    t: e.t, type, device: e.may, attempt: e.luot, part: e.phan, test: e.de, question: e.cau, kind: e.k, choice: e.chon, correct: e.dung,
    total: e.tong, mode: MODE[e.che_do], style: e.cach && MODE[e.cach], answers: e.tra_loi, position: e.vi_tri, discarded: e.bo,
    ...(type === 'draft' ? { times: e.giay } : { seconds: e.giay }),
    steps: b && drop({
      kind: b.dang && { chosen: b.dang.chon, expected: b.dang.mau, correct: b.dang.dung, seconds: b.dang.giay },
      color: b.to && { missed: b.to.sot, wrong: b.to.sai, correct: b.to.dung, seconds: b.to.giay },
      clue: b.dh && { missed: b.dh.sot, extra: b.dh.thua, correct: b.dh.dung, seconds: b.dh.giay },
      eliminate: b.loai && { list: b.loai.ds, wrong: b.loai.nham },
      meaning: b.nghia,
      choose: b.chon && { seconds: b.chon.giay },
    }),
  });
}

/** Events left in the first version's browser database, if any. The old database is only read. */
export async function readLegacyStore() {
  if (!(await indexedDB.databases?.())?.some((d) => d.name === 'luyen-de')) return [];
  return new Promise((resolve) => {
    const open = indexedDB.open('luyen-de');
    open.onerror = () => resolve([]);
    open.onsuccess = () => {
      const all = open.result.transaction('sk').objectStore('sk').getAll();
      all.onerror = () => resolve([]);
      all.onsuccess = () => { open.result.close(); resolve(all.result.map((r) => upgradeEvent(r.e))); };
    };
  });
}
