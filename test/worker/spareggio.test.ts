import { describe, expect, it } from "vitest";
import { decidiVincitore, scegliFinalisti } from "../../worker/spareggio";

const mazzo = [1, 2, 3, 4, 5].map((id) => ({ id }));
const voti = (movieId: number, si: number, veti = 0) => ({ movieId, si, veti });

describe("spareggio", () => {
  it("sceglieITrePiuVotatiMaLiMostraInOrdineDiMazzo", () => {
    expect(scegliFinalisti(mazzo, [voti(1, 1), voti(2, 1), voti(3, 2), voti(4, 1), voti(5, 3)])).toEqual([1, 3, 5]);
  });
  it("escludeChiNonHaSiEChiHaUnVeto", () => {
    expect(scegliFinalisti(mazzo, [voti(1, 0), voti(2, 3, 1), voti(3, 1)])).toEqual([3]);
    expect(scegliFinalisti(mazzo, [voti(1, 0), voti(2, 1, 1)])).toEqual([]);
  });
  it("vinceIlPiuSceltoSenzaSorteggio", () => {
    expect(decidiVincitore([1, 3, 3])).toEqual({ vincitore: 3, sorteggio: false });
  });
  it("aParitaSorteggiaSoloTraIPrimi", () => {
    const scelte = [1, 1, 2, 3, 3];
    expect(decidiVincitore(scelte, (n) => (expect(n).toBe(2), 0))).toEqual({ vincitore: 1, sorteggio: true });
    expect(decidiVincitore(scelte, () => 1)).toEqual({ vincitore: 3, sorteggio: true });
  });
  it("aParitaSceglieChiVienePrimaNelMazzo", () => {
    const deck = [{ id: 40 }, { id: 30 }, { id: 20 }, { id: 10 }];
    const sched = [voti(10, 1), voti(20, 1), voti(30, 1), voti(40, 1)];
    expect(scegliFinalisti(deck, sched)).toEqual([40, 30, 20]);
  });
});
