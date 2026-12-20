// db.ts·store.tsx·adapter.ts 테스트용 최소 BU / TastedRecord 스텁
export const TastedRecord = undefined;

const drunk = new Map();
export const BU = {
  list: [],
  drunk,
  resetTasted(recs = []) {
    drunk.clear();
    for (const r of recs) drunk.set(r.id, r);
  },
  tastedList() {
    return Array.from(drunk.values());
  },
  addTastedRec(rec) {
    drunk.set(rec.id, rec);
  },
  removeTastedRec(id) {
    drunk.delete(id);
  },
  resolve() {
    return null;
  },
};
