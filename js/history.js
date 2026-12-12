// Historique annuler / rétablir pour le détourage. Les états sont compressés (RLE) et en nombre limité.
import {rleEncode, rleDecode} from './maskrle.js';

export class History {
  constructor(limit = 40) {
    this.limit = limit;
    this.back = [];
    this.fwd = [];
  }
  get canUndo() {
    return this.back.length > 0;
  }
  get canRedo() {
    return this.fwd.length > 0;
  }
  /** À appeler AVANT de modifier le masque : mémorise l'état actuel. */
  record(mask) {
    this.back.push({runs: rleEncode(mask), n: mask.length});
    if (this.back.length > this.limit) this.back.shift();
    this.fwd = [];
  }
  undo(current) {
    if (!this.back.length) return null;
    this.fwd.push({runs: rleEncode(current), n: current.length});
    const s = this.back.pop();
    return rleDecode(s.runs, s.n);
  }
  redo(current) {
    if (!this.fwd.length) return null;
    this.back.push({runs: rleEncode(current), n: current.length});
    const s = this.fwd.pop();
    return rleDecode(s.runs, s.n);
  }
  /** Retire la dernière étape enregistrée (action finalement sans effet). */
  dropLast() {
    this.back.pop();
  }
  clear() {
    this.back = [];
    this.fwd = [];
  }
}
