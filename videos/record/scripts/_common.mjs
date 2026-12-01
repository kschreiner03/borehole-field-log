// Shared setup for the user-guide recordings: the oil lease example, and a new borehole in it with four layers.
export const oilLease = `loadLloydExample(); await w(400); S.sel = sortedList().find(b => b.name === 'BH24-01').id;`;
export const newBoreholeWithLayers = `${oilLease}
  const b0 = cur(), nb = blankBorehole(nextName()); for (const k of HEADER_COPY) nb[k] = b0[k]; nb.layers = [];
  for (const t of ['0-0.3 TOP', '0.3-1.2 CL silty, trace sand, firm, moist, brown', '1.2-3.0 SM fine grained, trace gravel, compact, moist, brown', '3.0-4.5 SP poorly graded, compact, wet, grey']) { const l = newLayer(0); l.top = l.bottom = null; nb.layers.push(l); ltApply(nb, l, t, { add: true }); }
  S.bh.set(nb.id, nb); store.save(nb); S.sel = nb.id; S.layer = 0; goTab('edit'); await w(400);`;
